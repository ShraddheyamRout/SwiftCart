import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import PDFDocument from "pdfkit";
import * as Sentry from "@sentry/node";
import {
  createAccessToken,
  createRefreshToken,
  verifyRefreshToken,
  authenticate,
  requireRole
} from "./auth.js";
import { dataStoreInfo, ensureDb, publicUser, readDb, writeDb } from "./db.js";
import { backupStatus, runBackup, scheduleDailyBackups } from "./backups.js";
import { logger, requestLogger } from "./logger.js";
import {
  isEmailConfigured,
  isSmsConfigured,
  messagingStatus,
  sendNotificationToUser,
  sendOtpToUser
} from "./notifications.js";

dotenv.config({ quiet: true });

const sentryEnabled = Boolean(process.env.SENTRY_DSN && process.env.NODE_ENV !== "test");

if (sentryEnabled) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || "development",
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.05),
    sendDefaultPii: false
  });
}

const app = express();
const port = Number(process.env.PORT || 5000);
const storeName = process.env.STORE_NAME || "StudentCart";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, "..");
const distPath = path.join(appRoot, "dist");
const uploadRoot = path.resolve(process.env.UPLOAD_DIR || path.join(appRoot, "server", "uploads"));
const advancePercent = 50;
const upiQrImageUrl = process.env.UPI_QR_IMAGE_URL || "/bharatpe-payment-qr.jpeg";
const upiPayeeName = process.env.UPI_PAYEE_NAME || "BharatPe UPI";
const assignedOwnerAccounts = [
  {
    id: "u-owner",
    name: "Subhalaxmi Owner",
    email: "subhalaxmia294@gmail.com",
    phone: "+91 90000 10001"
  },
  {
    id: "u-owner-2",
    name: "Shraddheyam Rout",
    email: "shraddheyamrout@gmail.com",
    phone: "+91 90000 10002"
  }
];
const allowedOwnerEmails = new Set(assignedOwnerAccounts.map((owner) => owner.email));
const defaultAssignedOwnerPassword = "Shraddheyam";

function looksPlaceholder(value) {
  return /change-this|replace-with|your-|your_|example|private-random|long-random/i.test(String(value || ""));
}

function assignedOwnerPassword() {
  const configuredPassword = String(process.env.OWNER_LOGIN_PASSWORD || "").trim();
  return configuredPassword && !looksPlaceholder(configuredPassword)
    ? configuredPassword
    : defaultAssignedOwnerPassword;
}

function assertProductionConfig() {
  if (process.env.NODE_ENV !== "production") return;
  const unsafeAccessSecret = !process.env.JWT_ACCESS_SECRET || process.env.JWT_ACCESS_SECRET.length < 32 || looksPlaceholder(process.env.JWT_ACCESS_SECRET);
  const unsafeRefreshSecret = !process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.length < 32 || looksPlaceholder(process.env.JWT_REFRESH_SECRET);
  const unsafeOwnerPassword = process.env.REQUIRE_PRIVATE_OWNER_PASSWORD === "true" && (
    !process.env.OWNER_LOGIN_PASSWORD ||
    process.env.OWNER_LOGIN_PASSWORD.length < 8 ||
    looksPlaceholder(process.env.OWNER_LOGIN_PASSWORD)
  );
  const unsafeMetricsToken = !process.env.METRICS_TOKEN || process.env.METRICS_TOKEN.length < 24 || looksPlaceholder(process.env.METRICS_TOKEN);
  const missing = [];
  if (unsafeAccessSecret) missing.push("JWT_ACCESS_SECRET");
  if (unsafeRefreshSecret) missing.push("JWT_REFRESH_SECRET");
  if (!process.env.CLIENT_ORIGIN) missing.push("CLIENT_ORIGIN");
  if (!process.env.PUBLIC_APP_URL) missing.push("PUBLIC_APP_URL");
  if (!process.env.DATABASE_URL) missing.push("DATABASE_URL");
  if (unsafeOwnerPassword) missing.push("OWNER_LOGIN_PASSWORD with at least 8 non-placeholder characters");
  if (process.env.REQUIRE_EMAIL_NOTIFICATIONS === "true" && !isEmailConfigured()) {
    missing.push("SMTP_* and NOTIFICATION_FROM_EMAIL");
  }
  if (process.env.REQUIRE_SMS_NOTIFICATIONS === "true" && !isSmsConfigured()) {
    missing.push("SMS_PROVIDER=twilio and TWILIO_*");
  }
  if (process.env.ENABLE_DAILY_BACKUPS !== "true") missing.push("ENABLE_DAILY_BACKUPS=true");
  if (!process.env.BACKUP_DIR) missing.push("BACKUP_DIR");
  if (!process.env.UPLOAD_DIR) missing.push("UPLOAD_DIR");
  if (unsafeMetricsToken) missing.push("METRICS_TOKEN with at least 24 non-placeholder characters");

  if (missing.length) {
    throw new Error(`Production configuration missing: ${missing.join(", ")}`);
  }
}

assertProductionConfig();

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(compression());
app.use(requestLogger);
app.use(cors({
  origin: process.env.CLIENT_ORIGIN
    ? process.env.CLIENT_ORIGIN.split(",").map((origin) => origin.trim())
    : process.env.NODE_ENV === "production"
      ? false
      : true
}));

app.use("/uploads", express.static(uploadRoot, { maxAge: "30d", immutable: true }));
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || "30mb" }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 80,
  standardHeaders: true,
  legacyHeaders: false
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.API_RATE_LIMIT_PER_MINUTE || 600),
  standardHeaders: true,
  legacyHeaders: false
});

app.use("/api", apiLimiter);
app.use("/api/auth", authLimiter);

const ownerOnly = [authenticate, requireAllowedOwner];
const customerOnly = [authenticate, requireRole("customer")];

function id(prefix) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function nowIso() {
  return new Date().toISOString();
}

async function passwordMatches(password, hash) {
  try {
    return Boolean(hash) && await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

async function syncAssignedOwners(db) {
  const password = assignedOwnerPassword();
  const ownerHash = await bcrypt.hash(password, 10);
  let changed = false;

  for (const account of assignedOwnerAccounts) {
    const email = account.email.toLowerCase();
    let user = db.users.find((item) => String(item.email || "").toLowerCase().trim() === email);

    if (!user) {
      const preferredIdAvailable = !db.users.some((item) => item.id === account.id);
      user = {
        id: preferredIdAvailable ? account.id : id("u"),
        name: account.name,
        email,
        passwordHash: ownerHash,
        role: "owner",
        phone: account.phone,
        addresses: [],
        refreshTokens: [],
        createdAt: nowIso()
      };
      db.users.push(user);
      changed = true;
      continue;
    }

    const updates = {
      name: user.name || account.name,
      email,
      role: "owner",
      phone: user.phone || account.phone,
      addresses: Array.isArray(user.addresses) ? user.addresses : [],
      refreshTokens: Array.isArray(user.refreshTokens) ? user.refreshTokens : []
    };

    for (const [key, value] of Object.entries(updates)) {
      if (user[key] !== value) {
        user[key] = value;
        changed = true;
      }
    }

    if (!(await passwordMatches(password, user.passwordHash))) {
      user.passwordHash = ownerHash;
      user.refreshTokens = [];
      changed = true;
    }
  }

  return changed;
}

async function syncAssignedOwnersFromStore() {
  const db = await readDb();
  if (await syncAssignedOwners(db)) {
    await writeDb(db);
    logger.info("assigned_owners_synced", {
      owners: assignedOwnerAccounts.map((owner) => owner.email)
    });
  }
}

function splitPayment(total) {
  const advanceAmount = Math.ceil(Number(total || 0) * (advancePercent / 100));
  return {
    advanceAmount,
    balanceAmount: Math.max(0, Number(total || 0) - advanceAmount)
  };
}

function paidAmount(order) {
  return Number(order.payment?.paidAmount ?? (order.payment?.status === "paid" ? order.total : 0));
}

function dueAmount(order) {
  return Math.max(0, Number(order.total || 0) - paidAmount(order));
}

function paymentStatusFromAmounts(order) {
  const paid = paidAmount(order);
  const due = Math.max(0, Number(order.total || 0) - paid);
  if (due <= 0) return "paid";
  if (order.payment?.advanceStatus === "pending_verification") return "advance_pending_verification";
  if (order.payment?.balanceStatus === "pending_verification") return "balance_pending_verification";
  if (paid >= Number(order.payment?.advanceAmount || 0)) return order.status === "delivered" ? "balance_due" : "advance_paid";
  return "advance_due";
}

function isQrPaymentMethod(method) {
  return method === "upi_qr";
}

function publicPaymentSettings() {
  return {
    advancePercent,
    upi: {
      enabled: true,
      payeeName: upiPayeeName,
      qrImageUrl: upiQrImageUrl
    }
  };
}

function statusTitle(status) {
  return String(status || "")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function finalPrice(product) {
  const discount = Number(product.discount || 0);
  return Math.max(0, Math.round(Number(product.price || 0) * (1 - discount / 100)));
}

function availableStock(product) {
  return Math.max(0, Number(product.stock || 0) - Number(product.reservedStock || 0));
}

function productForCustomer(product) {
  return {
    ...product,
    finalPrice: finalPrice(product),
    availableStock: availableStock(product)
  };
}

function productForOwner(product) {
  return {
    ...product,
    finalPrice: finalPrice(product),
    availableStock: availableStock(product),
    inventoryValue: availableStock(product) * finalPrice(product)
  };
}

function formatCurrency(value) {
  return `Rs. ${Math.round(Number(value || 0)).toLocaleString("en-IN")}`;
}

function escapeHtmlAttribute(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function sendIndexHtml(res) {
  const indexPath = path.join(distPath, "index.html");
  let html = await fs.readFile(indexPath, "utf8");
  const publicUrl = String(process.env.PUBLIC_APP_URL || "").replace(/\/+$/, "");
  const runtimeSeo = [
    publicUrl ? `<link rel="canonical" href="${escapeHtmlAttribute(publicUrl)}/" />` : "",
    publicUrl ? `<meta property="og:url" content="${escapeHtmlAttribute(publicUrl)}/" />` : "",
    process.env.GOOGLE_SITE_VERIFICATION
      ? `<meta name="google-site-verification" content="${escapeHtmlAttribute(process.env.GOOGLE_SITE_VERIFICATION)}" />`
      : ""
  ].filter(Boolean).join("\n    ");
  html = html.replace("<!-- runtime-seo -->", runtimeSeo);
  res.type("html").send(html);
}

function assertMetricsAccess(req, res, next) {
  const token = process.env.METRICS_TOKEN;
  if (!token && process.env.NODE_ENV !== "production") return next();
  const authHeader = req.headers.authorization || "";
  const supplied = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (token && supplied === token) return next();
  return res.status(401).type("text/plain").send("metrics token required");
}

function isAllowedOwner(user) {
  return user?.role !== "owner" || allowedOwnerEmails.has(String(user.email || "").toLowerCase());
}

function requireAllowedOwner(req, res, next) {
  if (!req.user || req.user.role !== "owner" || !isAllowedOwner(req.user)) {
    return res.status(403).json({ message: "You do not have access to this resource" });
  }
  next();
}

function addNotification(db, notification) {
  const entry = {
    id: id("ntf"),
    read: false,
    createdAt: nowIso(),
    ...notification
  };
  db.notifications.push(entry);
  return entry;
}

function notifyOwners(db, notification) {
  const owners = db.users.filter((user) => user.role === "owner" && isAllowedOwner(user));
  return owners.map((owner) => addNotification(db, {
    userId: owner.id,
    ...notification
  }));
}

function addOrderCustomerNotification(db, order, notification) {
  const user = db.users.find((item) => item.id === order.customerId);
  if (!user) return null;
  return addNotification(db, {
    userId: user.id,
    ...notification
  });
}

async function deliverExternalNotifications(db, notifications) {
  const entries = notifications.filter(Boolean);
  await Promise.all(entries.map(async (notification) => {
    const user = db.users.find((item) => item.id === notification.userId);
    const delivery = await sendNotificationToUser(user, notification);
    logger.info("notification_delivery", {
      notificationId: notification.id,
      userId: notification.userId,
      email: delivery.email?.status,
      sms: delivery.sms?.status
    });
  }));
}

async function persistAndDeliver(db, notifications = []) {
  await writeDb(db);
  await deliverExternalNotifications(db, Array.isArray(notifications) ? notifications : [notifications]);
}

function normalizeProduct(input, existing = {}) {
  const price = Number(input.price ?? existing.price ?? 0);
  const discount = Math.min(95, Math.max(0, Number(input.discount ?? existing.discount ?? 0)));
  const stock = Math.max(0, Number(input.stock ?? existing.stock ?? 0));
  const reservedStock = Math.max(0, Number(input.reservedStock ?? existing.reservedStock ?? 0));
  const images = Array.isArray(input.images)
    ? input.images.filter(Boolean)
    : typeof input.images === "string"
      ? input.images.split(",").map((item) => item.trim()).filter(Boolean)
      : existing.images || [];

  return {
    ...existing,
    name: String(input.name ?? existing.name ?? "").trim(),
    description: String(input.description ?? existing.description ?? "").trim(),
    price,
    discount,
    category: String(input.category ?? existing.category ?? "General").trim(),
    subcategory: String(input.subcategory ?? existing.subcategory ?? "Featured").trim(),
    brand: String(input.brand ?? existing.brand ?? "StudentCart").trim(),
    stock,
    reservedStock,
    warehouse: String(input.warehouse ?? existing.warehouse ?? "Main Warehouse").trim(),
    supplier: String(input.supplier ?? existing.supplier ?? "Direct").trim(),
    expiry: String(input.expiry ?? existing.expiry ?? "").trim(),
    sku: String(input.sku ?? existing.sku ?? `SKU-${crypto.randomUUID().slice(0, 6).toUpperCase()}`).trim(),
    barcode: String(input.barcode ?? existing.barcode ?? "").trim(),
    weight: String(input.weight ?? existing.weight ?? "").trim(),
    dimensions: String(input.dimensions ?? existing.dimensions ?? "").trim(),
    images,
    rating: Number(input.rating ?? existing.rating ?? 4.2),
    tags: Array.isArray(input.tags)
      ? input.tags
      : typeof input.tags === "string"
        ? input.tags.split(",").map((item) => item.trim()).filter(Boolean)
        : existing.tags || [],
    reviews: existing.reviews || [],
    sold: Number(existing.sold || 0),
    createdAt: existing.createdAt || nowIso(),
    updatedAt: nowIso()
  };
}

function validateProductPayload(product) {
  const missing = [];
  if (!product.name) missing.push("name");
  if (!product.description) missing.push("description");
  if (!product.price || product.price < 1) missing.push("price");
  if (!product.category) missing.push("category");
  if (!product.images.length) missing.push("images");
  return missing;
}

function uploadUrl(req, relativePath) {
  return `${req.protocol}://${req.get("host")}${relativePath}`;
}

function uploadError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function normalizeImageUpload(file) {
  const dataUrl = String(file?.dataUrl || "");
  const match = dataUrl.match(/^data:(image\/(?:png|jpe?g|webp|gif));base64,([a-z0-9+/=\s]+)$/i);
  if (!match) {
    throw uploadError("Only PNG, JPG, WEBP, or GIF image files can be uploaded");
  }

  const mimeType = match[1].toLowerCase().replace("image/jpg", "image/jpeg");
  const extensionByMime = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif"
  };
  const bytes = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  const maxBytes = Number(process.env.UPLOAD_MAX_IMAGE_MB || 5) * 1024 * 1024;
  if (!bytes.length) throw uploadError("Uploaded image is empty");
  if (bytes.length > maxBytes) {
    throw uploadError(`Each image must be ${process.env.UPLOAD_MAX_IMAGE_MB || 5}MB or smaller`);
  }

  return {
    bytes,
    mimeType,
    extension: extensionByMime[mimeType],
    originalName: String(file?.name || "product-image").slice(0, 120)
  };
}

function findOrCreateCart(db, userId) {
  let cart = db.carts.find((item) => item.userId === userId);
  if (!cart) {
    cart = { userId, items: [], couponCode: null, updatedAt: nowIso() };
    db.carts.push(cart);
  }
  return cart;
}

function validCoupon(db, code, subtotal) {
  if (!code) return null;
  const coupon = db.coupons.find((item) => item.code.toUpperCase() === code.toUpperCase() && item.active);
  if (!coupon) return null;
  if (new Date(coupon.expiresAt).getTime() < Date.now()) return null;
  if (subtotal < Number(coupon.minOrder || 0)) return null;
  return coupon;
}

function couponDiscount(coupon, subtotal) {
  if (!coupon) return 0;
  const raw =
    coupon.discountType === "percentage"
      ? Math.round(subtotal * (Number(coupon.value || 0) / 100))
      : Number(coupon.value || 0);
  return Math.min(raw, Number(coupon.maxDiscount || raw));
}

function cartSummaryFromRawItems(db, rawItems = [], couponCode = null, updatedAt = nowIso()) {
  const items = (Array.isArray(rawItems) ? rawItems : [])
    .map((item) => {
      const product = db.products.find((entry) => entry.id === item.productId);
      if (!product) return null;
      const unitPrice = finalPrice(product);
      const quantity = Math.max(1, Math.floor(Number(item.quantity || 1)));
      return {
        productId: product.id,
        name: product.name,
        image: product.images[0],
        category: product.category,
        brand: product.brand,
        quantity,
        maxQuantity: availableStock(product),
        unitPrice,
        mrpUnitPrice: Number(product.price),
        discount: Number(product.discount || 0),
        lineTotal: unitPrice * quantity
      };
    })
    .filter(Boolean);

  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const coupon = validCoupon(db, couponCode, subtotal);
  const discountTotal = couponDiscount(coupon, subtotal);
  const taxable = Math.max(0, subtotal - discountTotal);
  const tax = Math.round(taxable * 0.05);
  const deliveryFee = taxable > 999 || taxable === 0 ? 0 : 39;
  const total = taxable + tax + deliveryFee;
  const split = splitPayment(total);

  return {
    items,
    couponCode: coupon?.code || null,
    coupon,
    subtotal,
    discountTotal,
    tax,
    deliveryFee,
    total,
    advancePercent,
    advanceAmount: split.advanceAmount,
    balanceAmount: split.balanceAmount,
    updatedAt
  };
}

function cartSummary(db, userId) {
  const cart = findOrCreateCart(db, userId);
  return cartSummaryFromRawItems(db, cart.items, cart.couponCode, cart.updatedAt);
}

function validationError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function conflictError(message) {
  const error = new Error(message);
  error.status = 409;
  return error;
}

function normalizeCheckoutAddress(input = {}) {
  const address = {
    label: String(input.label || "Delivery").trim(),
    line1: String(input.line1 || "").trim(),
    city: String(input.city || "").trim(),
    state: String(input.state || "").trim(),
    pincode: String(input.pincode || "").trim()
  };
  const missing = ["line1", "city", "state", "pincode"].filter((key) => !address[key]);
  if (missing.length) {
    throw validationError(`Delivery address is missing: ${missing.join(", ")}`);
  }
  return address;
}

function normalizeCheckoutContact({ customer = {}, address = {}, fallback = {} } = {}) {
  const customerInput = customer || {};
  const fallbackInput = fallback || {};
  const addressInput = address || customerInput.address || fallbackInput.address || {};
  const name = String(customerInput.name ?? fallbackInput.name ?? "").trim();
  const email = String(customerInput.email ?? fallbackInput.email ?? "").toLowerCase().trim();
  const phone = String(customerInput.phone ?? fallbackInput.phone ?? "").trim();
  const phoneDigits = phone.replace(/\D/g, "");
  if (!name) throw validationError("Customer name is required");
  if (phoneDigits.length < 7) throw validationError("Customer phone/contact number is required");

  return {
    id: fallbackInput.id || null,
    name,
    email,
    phone,
    guest: Boolean(fallbackInput.guest),
    address: normalizeCheckoutAddress(addressInput)
  };
}

function orderCustomerSnapshot(contact, customerId) {
  return {
    id: customerId,
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    guest: Boolean(contact.guest),
    address: contact.address
  };
}

function assertCheckoutStock(summary) {
  for (const item of summary.items) {
    if (item.quantity > item.maxQuantity) {
      throw conflictError(`${item.name} has only ${item.maxQuantity} available`);
    }
  }
}

function buildQrOrder({ orderId, customerId, contact, summary, manualReference, createdAt }) {
  const split = splitPayment(summary.total);
  const status = "payment_review";
  return {
    id: orderId,
    customerId,
    customer: orderCustomerSnapshot(contact, customerId),
    items: summary.items.map((item) => ({
      productId: item.productId,
      name: item.name,
      quantity: item.quantity,
      price: item.unitPrice,
      category: item.category
    })),
    subtotal: summary.subtotal,
    discountTotal: summary.discountTotal,
    tax: summary.tax,
    deliveryFee: summary.deliveryFee,
    total: summary.total,
    status,
    statusHistory: [{ status, at: createdAt }],
    payment: {
      method: "upi_qr",
      status: "advance_pending_verification",
      transactionId: id("pay"),
      upiReference: manualReference,
      advanceAmount: split.advanceAmount,
      balanceAmount: split.balanceAmount,
      paidAmount: 0,
      dueAmount: summary.total,
      advanceStatus: "pending_verification",
      balanceStatus: split.balanceAmount > 0 ? "due_after_delivery" : "paid"
    },
    couponCode: summary.couponCode,
    address: contact.address,
    invoiceNumber: `INV-${new Date().getFullYear()}-${orderId.toUpperCase()}`,
    createdAt,
    updatedAt: createdAt
  };
}

function applyOrderStock(db, summary, createdAt) {
  for (const item of summary.items) {
    const product = db.products.find((entry) => entry.id === item.productId);
    if (!product) continue;
    product.stock = Math.max(0, Number(product.stock || 0) - item.quantity);
    product.sold = Number(product.sold || 0) + item.quantity;
    product.updatedAt = createdAt;
  }
}

function createAdvanceTransaction({ order, customerId, amount, manualReference, createdAt }) {
  return {
    id: id("txn"),
    orderId: order.id,
    customerId,
    amount,
    method: order.payment.method,
    status: "pending",
    stage: "advance",
    gateway: "upi_qr",
    transactionId: null,
    reference: manualReference,
    createdAt,
    verifiedAt: null
  };
}

function customerSnapshotForOrder(db, order) {
  const registered = db.users.find((user) => user.id === order.customerId);
  if (registered) return publicUser(registered);
  if (order.customer) {
    return {
      id: order.customerId,
      name: order.customer.name || "Guest customer",
      email: order.customer.email || "",
      phone: order.customer.phone || "",
      role: "guest_customer",
      addresses: order.customer.address ? [order.customer.address] : [],
      guest: true
    };
  }
  return {
    id: order.customerId,
    name: "Unknown customer",
    email: "",
    phone: "",
    role: "guest_customer",
    addresses: [],
    guest: true
  };
}

function assertOwnerOrSelf(req, targetUserId) {
  return (req.user.role === "owner" && isAllowedOwner(req.user)) || req.user.id === targetUserId;
}

function calculateAnalytics(db) {
  const nonCancelledOrders = db.orders.filter((order) => !["cancelled", "refunded"].includes(order.status));
  const paidOrders = nonCancelledOrders.filter((order) => paidAmount(order) > 0);
  const revenue = paidOrders.reduce((sum, order) => sum + paidAmount(order), 0);
  const bookedRevenue = nonCancelledOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const outstandingRevenue = nonCancelledOrders.reduce((sum, order) => sum + dueAmount(order), 0);
  const ordersCount = db.orders.length;
  const customers = Array.from(customerMap(db).values());
  const customerSpend = new Map();
  const productSales = new Map();
  const categorySales = new Map();
  const paymentSplit = new Map();
  const citySales = new Map();
  const brandSales = new Map();
  const daySales = new Map();

  for (const order of paidOrders) {
    customerSpend.set(order.customerId, (customerSpend.get(order.customerId) || 0) + paidAmount(order));
    paymentSplit.set(order.payment.method, (paymentSplit.get(order.payment.method) || 0) + 1);
    citySales.set(order.address?.city || "Unknown", (citySales.get(order.address?.city || "Unknown") || 0) + paidAmount(order));
    const day = new Date(order.createdAt).toISOString().slice(0, 10);
    daySales.set(day, (daySales.get(day) || 0) + paidAmount(order));

    for (const item of order.items) {
      const product = db.products.find((entry) => entry.id === item.productId);
      const current = productSales.get(item.productId) || {
        productId: item.productId,
        name: item.name,
        quantity: 0,
        revenue: 0
      };
      current.quantity += Number(item.quantity || 0);
      current.revenue += Number(item.price || 0) * Number(item.quantity || 0);
      productSales.set(item.productId, current);
      categorySales.set(item.category || product?.category || "General", (categorySales.get(item.category || product?.category || "General") || 0) + Number(item.price || 0) * Number(item.quantity || 0));
      brandSales.set(product?.brand || "Unknown", (brandSales.get(product?.brand || "Unknown") || 0) + Number(item.price || 0) * Number(item.quantity || 0));
    }
  }

  const trend = Array.from(daySales.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-10)
    .map(([date, value]) => ({ date, revenue: value, orders: paidOrders.filter((order) => order.createdAt.slice(0, 10) === date).length }));

  const topProducts = Array.from(productSales.values())
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 6);

  const lowStockProducts = db.products
    .map(productForOwner)
    .filter((product) => product.availableStock <= 10)
    .sort((a, b) => a.availableStock - b.availableStock);

  const topCustomers = Array.from(customerSpend.entries())
    .map(([customerId, value]) => {
      const customer = customers.find((user) => user.id === customerId);
      return {
        customerId,
        name: customer?.name || "Unknown customer",
        email: customer?.email || "",
        revenue: value,
        orders: paidOrders.filter((order) => order.customerId === customerId).length
      };
    })
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const cancelledOrders = db.orders.filter((order) => order.status === "cancelled").length;
  const refundOrders = db.orders.filter((order) => ["refund_requested", "refunded"].includes(order.status)).length;
  const repeatCustomers = customers.filter((customer) => db.orders.filter((order) => order.customerId === customer.id).length > 1).length;
  const inventoryValue = db.products.reduce((sum, product) => sum + availableStock(product) * finalPrice(product), 0);
  const estimatedProfit = Math.round(revenue * 0.28);
  const averageOrderValue = paidOrders.length ? Math.round(revenue / paidOrders.length) : 0;
  const visitorEstimate = Math.max(380, ordersCount * 84);
  const cartEstimate = Math.max(120, ordersCount * 32);
  const checkoutEstimate = Math.max(45, ordersCount * 14);

  const aiInsights = [
    lowStockProducts.length
      ? `${lowStockProducts[0].name} is below the low-stock threshold. Restock before the next campaign.`
      : "Inventory is healthy across all active products.",
    topProducts.length
      ? `${topProducts[0].name} is the fastest-moving product. Keep it visible in search and offers.`
      : "Top-product signals will appear after more orders.",
    refundOrders
      ? "Refund activity needs review. Check product descriptions, delivery ETA, and support notes."
      : "Refund risk is currently low."
  ];

  return {
    summary: {
      revenue,
      bookedRevenue,
      outstandingRevenue,
      ordersCount,
      customersCount: customers.length,
      productsCount: db.products.length,
      estimatedProfit,
      averageOrderValue,
      pendingOrders: db.orders.filter((order) => ["payment_review", "placed", "paid", "packed", "shipped", "out_for_delivery"].includes(order.status)).length,
      cancelledOrders,
      refunds: refundOrders,
      repeatCustomers,
      retentionRate: customers.length ? Math.round((repeatCustomers / customers.length) * 100) : 0,
      conversionRate: Math.round((paidOrders.length / visitorEstimate) * 1000) / 10,
      returnRate: ordersCount ? Math.round((refundOrders / ordersCount) * 1000) / 10 : 0,
      inventoryValue,
      profitMargin: revenue ? Math.round((estimatedProfit / revenue) * 1000) / 10 : 0
    },
    trend,
    topProducts,
    revenueByCategory: Array.from(categorySales.entries()).map(([name, value]) => ({ name, value })),
    revenueByBrand: Array.from(brandSales.entries()).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6),
    revenueByCity: Array.from(citySales.entries()).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6),
    paymentMethodSplit: Array.from(paymentSplit.entries()).map(([name, value]) => ({ name, value })),
    lowStockProducts,
    topCustomers,
    salesFunnel: [
      { stage: "Visitors", value: visitorEstimate },
      { stage: "Searches", value: Math.round(visitorEstimate * 0.64) },
      { stage: "Carts", value: cartEstimate },
      { stage: "Checkout", value: checkoutEstimate },
      { stage: "Orders", value: paidOrders.length }
    ],
    forecasts: {
      nextMonthRevenue: Math.round(revenue * 1.18),
      demandLiftPercent: 18,
      inventoryRunwayDays: lowStockProducts.length ? 5 : 21
    },
    aiInsights
  };
}

function orderInvoice(order, customer) {
  const lines = [
    `Invoice: ${order.invoiceNumber}`,
    `Customer: ${customer?.name || order.customerId}`,
    `Phone: ${customer?.phone || order.customer?.phone || "Not available"}`,
    `Order: ${order.id}`,
    `Date: ${new Date(order.createdAt).toLocaleDateString("en-IN")}`,
    "",
    "Items"
  ];

  for (const item of order.items) {
    lines.push(`${item.name} x ${item.quantity} - Rs. ${item.price * item.quantity}`);
  }

  lines.push("");
  lines.push(`Subtotal: Rs. ${order.subtotal}`);
  lines.push(`Discount: Rs. ${order.discountTotal}`);
  lines.push(`GST: Rs. ${order.tax}`);
  lines.push(`Delivery: Rs. ${order.deliveryFee}`);
  lines.push(`Total: Rs. ${order.total}`);
  lines.push(`Advance paid: Rs. ${paidAmount(order)}`);
  lines.push(`Balance due: Rs. ${dueAmount(order)}`);
  lines.push(`Payment: ${order.payment.method} (${paymentStatusFromAmounts(order)})`);
  return lines.join("\n");
}

function renderInvoicePdf(res, order, customer) {
  const doc = new PDFDocument({ margin: 48, size: "A4" });
  res.header("Content-Type", "application/pdf");
  res.header("Content-Disposition", `attachment; filename="${order.invoiceNumber}.pdf"`);
  doc.pipe(res);

  doc
    .fontSize(22)
    .text(`${storeName} Invoice`, { align: "left" })
    .fontSize(10)
    .fillColor("#65716a")
    .text("Professional marketplace invoice", { align: "left" })
    .moveDown(1.5);

  doc.fillColor("#17211b").fontSize(11);
  doc.text(`Invoice: ${order.invoiceNumber}`);
  doc.text(`Order: ${order.id}`);
  doc.text(`Date: ${new Date(order.createdAt).toLocaleString("en-IN")}`);
  doc.text(`Customer: ${customer?.name || order.customerId}`);
  doc.text(`Email: ${customer?.email || "Not available"}`);
  doc.text(`Phone: ${customer?.phone || order.customer?.phone || "Not available"}`);
  if (order.address) {
    doc.text(`Address: ${order.address.line1}, ${order.address.city}, ${order.address.state} - ${order.address.pincode}`);
  }
  doc.moveDown();

  const startY = doc.y;
  doc.fontSize(10).fillColor("#65716a");
  doc.text("Item", 48, startY);
  doc.text("Qty", 330, startY, { width: 40, align: "right" });
  doc.text("Rate", 390, startY, { width: 70, align: "right" });
  doc.text("Amount", 475, startY, { width: 70, align: "right" });
  doc.moveTo(48, startY + 16).lineTo(545, startY + 16).strokeColor("#dfe5de").stroke();
  doc.moveDown(1.2);

  doc.fillColor("#17211b").fontSize(10);
  for (const item of order.items) {
    const rowY = doc.y;
    doc.text(item.name, 48, rowY, { width: 260 });
    doc.text(String(item.quantity), 330, rowY, { width: 40, align: "right" });
    doc.text(`Rs. ${item.price}`, 390, rowY, { width: 70, align: "right" });
    doc.text(`Rs. ${item.price * item.quantity}`, 475, rowY, { width: 70, align: "right" });
    doc.moveDown(0.9);
  }

  doc.moveDown();
  const totals = [
    ["Subtotal", order.subtotal],
    ["Discount", -Number(order.discountTotal || 0)],
    ["GST", order.tax],
    ["Delivery", order.deliveryFee],
    ["Total", order.total],
    ["Advance paid", paidAmount(order)],
    ["Balance due", dueAmount(order)]
  ];
  for (const [label, value] of totals) {
    doc.font(label === "Total" ? "Helvetica-Bold" : "Helvetica");
    doc.text(label, 360, doc.y, { width: 80 });
    doc.text(`Rs. ${value}`, 455, doc.y - 12, { width: 90, align: "right" });
    doc.moveDown(0.5);
  }

  doc.moveDown();
  doc.font("Helvetica").fillColor("#65716a").fontSize(9);
  doc.text(`Payment: ${order.payment.method} / ${paymentStatusFromAmounts(order)}`);
  doc.text(`Thank you for shopping with ${storeName}.`);
  doc.end();
}

function exportOrdersCsv(orders) {
  const rows = [
    ["Order ID", "Customer", "Phone", "Address", "Date", "Status", "Payment", "Items", "Total", "Paid", "Due"],
    ...orders.map((order) => [
      order.id,
      order.customer?.name || order.customerId,
      order.customer?.phone || "",
      order.address ? `${order.address.line1}, ${order.address.city}, ${order.address.state} ${order.address.pincode}` : "",
      order.createdAt,
      order.status,
      `${order.payment?.method || ""} / ${paymentStatusFromAmounts(order)}`,
      order.items.map((item) => `${item.name} x ${item.quantity}`).join("; "),
      order.total,
      paidAmount(order),
      dueAmount(order)
    ])
  ];

  return rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
    .join("\n");
}

function exportProductsCsv(products) {
  const rows = [
    ["Product ID", "Name", "Category", "Brand", "MRP", "Discount", "Final Price", "Stock", "Reserved", "Available", "Sold", "Inventory Value"],
    ...products.map((product) => {
      const ownerProduct = productForOwner(product);
      return [
        ownerProduct.id,
        ownerProduct.name,
        ownerProduct.category,
        ownerProduct.brand,
        ownerProduct.price,
        ownerProduct.discount,
        ownerProduct.finalPrice,
        ownerProduct.stock,
        ownerProduct.reservedStock,
        ownerProduct.availableStock,
        ownerProduct.sold,
        ownerProduct.inventoryValue
      ];
    })
  ];

  return rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
    .join("\n");
}

function customerMap(db) {
  const customers = new Map(db.users
    .filter((user) => user.role === "customer")
    .map((user) => [user.id, publicUser(user)]));

  for (const order of db.orders) {
    if (customers.has(order.customerId)) continue;
    customers.set(order.customerId, customerSnapshotForOrder(db, order));
  }

  return customers;
}

function paymentRows(db) {
  const customers = customerMap(db);
  return db.transactions
    .map((transaction) => {
      const order = db.orders.find((item) => item.id === transaction.orderId);
      const customer = customers.get(transaction.customerId);
      return {
        ...transaction,
        orderStatus: order?.status || "unknown",
        paymentStatus: order ? paymentStatusFromAmounts(order) : transaction.status,
        stage: transaction.stage || "full",
        reference: transaction.reference || transaction.transactionId || "",
        customerName: customer?.name || "Unknown customer",
        customerEmail: customer?.email || "",
        customerPhone: customer?.phone || ""
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function refundRows(db) {
  const customers = customerMap(db);
  return db.orders
    .filter((order) => ["refund_requested", "refunded", "cancelled"].includes(order.status) || order.payment?.status === "refunded")
    .map((order) => {
      const customer = customers.get(order.customerId);
      return {
        id: `refund_${order.id}`,
        orderId: order.id,
        customerId: order.customerId,
        customerName: customer?.name || "Unknown customer",
        customerPhone: customer?.phone || "",
        amount: paidAmount(order) || order.total,
        status: order.status === "refunded" || order.payment?.status === "refunded" ? "refunded" : order.status,
        paymentStatus: order.payment?.status || "unknown",
        method: order.payment?.method || "unknown",
        createdAt: order.updatedAt || order.createdAt
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function invoiceRows(db) {
  const customers = customerMap(db);
  return db.orders
    .map((order) => {
      const customer = customers.get(order.customerId);
      return {
        invoiceNumber: order.invoiceNumber,
        orderId: order.id,
        customerName: customer?.name || "Unknown customer",
        customerEmail: customer?.email || "",
        customerPhone: customer?.phone || "",
        total: order.total,
        paidAmount: paidAmount(order),
        dueAmount: dueAmount(order),
        tax: order.tax,
        paymentStatus: paymentStatusFromAmounts(order),
        orderStatus: order.status,
        createdAt: order.createdAt
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function recommendProducts(db, userId) {
  const wishlist = db.wishlists.find((item) => item.userId === userId)?.productIds || [];
  const recent = db.recentlyViewed.find((item) => item.userId === userId)?.productIds || [];
  const boughtItems = db.orders
    .filter((order) => order.customerId === userId)
    .flatMap((order) => order.items);
  const boughtProductIds = new Set(boughtItems.map((item) => item.productId));
  const categories = new Set([
    ...boughtItems.map((item) => item.category),
    ...wishlist.map((productId) => db.products.find((product) => product.id === productId)?.category),
    ...recent.map((productId) => db.products.find((product) => product.id === productId)?.category)
  ].filter(Boolean));

  const candidates = db.products
    .map(productForCustomer)
    .filter((product) => !boughtProductIds.has(product.id))
    .map((product) => ({
      ...product,
      score:
        Number(product.sold || 0) * 0.6 +
        Number(product.rating || 0) * 18 +
        Number(product.discount || 0) * 2 +
        (categories.has(product.category) ? 80 : 0) +
        (product.availableStock > 0 ? 15 : -100)
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  return candidates;
}

function categoryRows(db) {
  const rows = new Map();
  for (const product of db.products) {
    const name = product.category || "General";
    const current = rows.get(name) || {
      name,
      count: 0,
      available: 0,
      subcategories: new Set(),
      brands: new Set()
    };
    current.count += 1;
    current.available += availableStock(product);
    if (product.subcategory) current.subcategories.add(product.subcategory);
    if (product.brand) current.brands.add(product.brand);
    rows.set(name, current);
  }

  return Array.from(rows.values())
    .map((row) => ({
      ...row,
      subcategories: Array.from(row.subcategories).sort(),
      brands: Array.from(row.brands).sort()
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function dashboardHealth(db) {
  const lowStock = db.products.filter((product) => availableStock(product) <= 10).length;
  const openSupport = db.supportTickets.filter((ticket) => ticket.status !== "closed").length;
  const failedPayments = db.transactions.filter((transaction) => transaction.status === "failed").length;
  const pendingRefunds = db.orders.filter((order) => order.status === "refund_requested").length;
  const store = dataStoreInfo();
  const messaging = messagingStatus();
  const backups = backupStatus();

  return {
    score: Math.max(62, 100 - lowStock * 6 - openSupport * 4 - failedPayments * 8 - pendingRefunds * 6),
    checks: [
      { label: "JWT role protection", status: "healthy" },
      { label: "PostgreSQL database", status: store.mode === "postgres" ? "healthy" : "configure" },
      { label: "QR payment review", status: "healthy" },
      { label: "Email notifications", status: messaging.email === "configured" ? "healthy" : "configure" },
      { label: "SMS notifications", status: messaging.sms === "configured" ? "healthy" : "configure" },
      { label: "Daily backups", status: backups.enabled ? "healthy" : "configure" },
      { label: "Low-stock alerts", status: lowStock ? "attention" : "healthy", count: lowStock },
      { label: "Support SLA", status: openSupport ? "attention" : "healthy", count: openSupport },
      { label: "Refund queue", status: pendingRefunds ? "attention" : "healthy", count: pendingRefunds }
    ]
  };
}

app.get("/api/health", asyncHandler(async (_req, res) => {
  const db = await readDb();
  const store = dataStoreInfo();
  res.json({
    ok: true,
    service: "studentcart-api",
    time: nowIso(),
    environment: process.env.NODE_ENV || "development",
    uptimeSeconds: Math.round(process.uptime()),
    memory: process.memoryUsage(),
    database: {
      ...store,
      users: db.users.length,
      products: db.products.length,
      orders: db.orders.length
    },
    integrations: {
      upiQr: "configured",
      messaging: messagingStatus(),
      backups: backupStatus(),
      sentry: sentryEnabled ? "configured" : "needs_configuration"
    },
    health: dashboardHealth(db)
  });
}));

app.get("/api/metrics", assertMetricsAccess, asyncHandler(async (_req, res) => {
  const db = await readDb();
  const memory = process.memoryUsage();
  const pendingPayments = db.transactions.filter((transaction) => transaction.status === "pending").length;
  const failedPayments = db.transactions.filter((transaction) => transaction.status === "failed").length;
  const openSupport = db.supportTickets.filter((ticket) => ticket.status !== "closed").length;
  const rows = {
    studentcart_uptime_seconds: Math.round(process.uptime()),
    studentcart_users_total: db.users.length,
    studentcart_products_total: db.products.length,
    studentcart_orders_total: db.orders.length,
    studentcart_pending_payments_total: pendingPayments,
    studentcart_failed_payments_total: failedPayments,
    studentcart_open_support_tickets_total: openSupport,
    studentcart_memory_heap_used_bytes: memory.heapUsed,
    studentcart_memory_rss_bytes: memory.rss,
    studentcart_database_postgres_enabled: dataStoreInfo().mode === "postgres" ? 1 : 0
  };
  res.type("text/plain").send(Object.entries(rows).map(([key, value]) => `${key} ${value}`).join("\n"));
}));

app.get("/api/payments/options", (_req, res) => {
  res.json(publicPaymentSettings());
});

app.get("/robots.txt", (req, res) => {
  const baseUrl = (process.env.PUBLIC_APP_URL || process.env.CLIENT_ORIGIN || `${req.protocol}://${req.get("host")}`).split(",")[0].trim();
  res.type("text/plain").send([
    "User-agent: *",
    "Allow: /",
    `Sitemap: ${baseUrl}/sitemap.xml`
  ].join("\n"));
});

app.get("/sitemap.xml", (req, res) => {
  const baseUrl = (process.env.PUBLIC_APP_URL || process.env.CLIENT_ORIGIN || `${req.protocol}://${req.get("host")}`).split(",")[0].trim();
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`);
});

app.post("/api/auth/signup/:role", asyncHandler(async (req, res) => {
  const role = req.params.role;
  if (!["owner", "customer"].includes(role)) {
    return res.status(400).json({ message: "Role must be owner or customer" });
  }
  if (role === "owner") {
    return res.status(403).json({ message: "Owner signup is disabled. Use an assigned owner account." });
  }

  const { name, email, password, phone } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: "Name, email, and password are required" });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters" });
  }

  const db = await readDb();
  const normalizedEmail = String(email).toLowerCase().trim();
  if (db.users.some((user) => user.email === normalizedEmail)) {
    return res.status(409).json({ message: "Email already registered" });
  }
  const user = {
    id: id("u"),
    name: String(name).trim(),
    email: normalizedEmail,
    passwordHash: await bcrypt.hash(password, 10),
    role,
    phone: phone || "",
    addresses: [],
    refreshTokens: [],
    createdAt: nowIso()
  };
  db.users.push(user);
  if (role === "customer") {
    db.carts.push({ userId: user.id, items: [], couponCode: null, updatedAt: nowIso() });
    db.wishlists.push({ userId: user.id, productIds: [] });
  }

  const accessToken = createAccessToken(user);
  const refreshToken = createRefreshToken(user);
  user.refreshTokens.push(refreshToken);
  await writeDb(db);

  res.status(201).json({ user: publicUser(user), accessToken, refreshToken });
}));

app.post("/api/auth/login", asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = String(email || "").toLowerCase().trim();
  const db = await readDb();
  if (allowedOwnerEmails.has(normalizedEmail) && await syncAssignedOwners(db)) {
    await writeDb(db);
  }

  const user = db.users.find((item) => item.email === normalizedEmail);

  if (!user || !(await bcrypt.compare(String(password || ""), user.passwordHash))) {
    return res.status(401).json({ message: "Invalid email or password" });
  }
  if (!isAllowedOwner(user)) {
    return res.status(403).json({ message: "This owner account is not enabled" });
  }

  const accessToken = createAccessToken(user);
  const refreshToken = createRefreshToken(user);
  user.refreshTokens = [...(user.refreshTokens || []).slice(-4), refreshToken];
  await writeDb(db);

  res.json({ user: publicUser(user), accessToken, refreshToken });
}));

app.post("/api/auth/refresh", asyncHandler(async (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) return res.status(400).json({ message: "Refresh token required" });

  const payload = verifyRefreshToken(refreshToken);
  const db = await readDb();
  const user = db.users.find((item) => item.id === payload.sub);

  if (!user || !(user.refreshTokens || []).includes(refreshToken)) {
    return res.status(401).json({ message: "Refresh token rejected" });
  }
  if (!isAllowedOwner(user)) {
    return res.status(403).json({ message: "This owner account is not enabled" });
  }

  const accessToken = createAccessToken(user);
  res.json({ user: publicUser(user), accessToken });
}));

app.post("/api/auth/logout", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const user = db.users.find((item) => item.id === req.user.id);
  if (user) {
    const refreshToken = String(req.body.refreshToken || "");
    user.refreshTokens = refreshToken
      ? (user.refreshTokens || []).filter((token) => token !== refreshToken)
      : [];
    await writeDb(db);
  }
  res.status(204).end();
}));

app.post("/api/auth/forgot-password", asyncHandler(async (req, res) => {
  const db = await readDb();
  const user = db.users.find((item) => item.email === String(req.body.email || "").toLowerCase().trim());
  if (!user) {
    return res.json({ message: "If the email exists, an OTP has been sent" });
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  user.resetOtp = otp;
  user.resetOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await writeDb(db);
  const delivery = await sendOtpToUser(user, otp);

  res.json({
    message: "If the email exists, an OTP has been sent",
    ...(process.env.NODE_ENV === "production" ? {} : { devOtp: otp, delivery })
  });
}));

app.post("/api/auth/reset-password", asyncHandler(async (req, res) => {
  const { email, otp, password } = req.body;
  const db = await readDb();
  const user = db.users.find((item) => item.email === String(email || "").toLowerCase().trim());
  if (!user || user.resetOtp !== String(otp) || new Date(user.resetOtpExpiresAt).getTime() < Date.now()) {
    return res.status(400).json({ message: "Invalid or expired OTP" });
  }

  user.passwordHash = await bcrypt.hash(String(password), 10);
  user.resetOtp = null;
  user.resetOtpExpiresAt = null;
  user.refreshTokens = [];
  await writeDb(db);

  res.json({ message: "Password reset successfully" });
}));

app.get("/api/me", authenticate, (req, res) => {
  res.json({ user: req.user });
});

app.get("/api/products", asyncHandler(async (req, res) => {
  const db = await readDb();
  const {
    search = "",
    category = "All",
    subcategory = "",
    brand = "",
    minPrice,
    maxPrice,
    rating,
    discount,
    sort = "relevance"
  } = req.query;

  const searchText = String(search).toLowerCase().trim();
  const categoryText = String(category).toLowerCase().trim();
  const subcategoryText = String(subcategory).toLowerCase().trim();
  const brandText = String(brand).toLowerCase().trim();
  let products = db.products.map(productForCustomer);

  if (searchText) {
    products = products.filter((product) => {
      const haystack = [
        product.name,
        product.description,
        product.category,
        product.subcategory,
        product.brand,
        ...(product.tags || [])
      ].join(" ").toLowerCase();
      return haystack.includes(searchText);
    });
  }

  if (categoryText && categoryText !== "all") {
    products = products.filter((product) => String(product.category || "").toLowerCase() === categoryText);
  }
  if (subcategoryText) {
    products = products.filter((product) => String(product.subcategory || "").toLowerCase() === subcategoryText);
  }
  if (brandText) {
    products = products.filter((product) => String(product.brand || "").toLowerCase() === brandText);
  }
  if (minPrice !== undefined && minPrice !== "") {
    products = products.filter((product) => product.finalPrice >= Number(minPrice));
  }
  if (maxPrice !== undefined && maxPrice !== "") {
    products = products.filter((product) => product.finalPrice <= Number(maxPrice));
  }
  if (rating !== undefined && rating !== "") {
    products = products.filter((product) => product.rating >= Number(rating));
  }
  if (discount !== undefined && discount !== "") {
    products = products.filter((product) => product.discount >= Number(discount));
  }

  const sorters = {
    "price-asc": (a, b) => a.finalPrice - b.finalPrice,
    "price-desc": (a, b) => b.finalPrice - a.finalPrice,
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    "best-selling": (a, b) => Number(b.sold || 0) - Number(a.sold || 0),
    rating: (a, b) => Number(b.rating || 0) - Number(a.rating || 0),
    discount: (a, b) => Number(b.discount || 0) - Number(a.discount || 0)
  };

  if (sorters[sort]) {
    products.sort(sorters[sort]);
  }

  res.json({
    products,
    categories: ["All", ...new Set(db.products.map((product) => product.category).filter(Boolean))],
    categoryDetails: categoryRows(db),
    total: products.length
  });
}));

app.get("/api/categories", asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({
    categories: categoryRows(db),
    all: {
      name: "All",
      count: db.products.length,
      available: db.products.reduce((sum, product) => sum + availableStock(product), 0)
    }
  });
}));

app.get("/api/products/:id", asyncHandler(async (req, res) => {
  const db = await readDb();
  const product = db.products.find((item) => item.id === req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found" });
  res.json({ product: productForCustomer(product) });
}));

app.get("/api/recommendations", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  res.json({
    products: recommendProducts(db, req.user.id),
    reason: "Based on your orders, wishlist, popular products, ratings, discounts, and available stock"
  });
}));

app.get("/api/recently-viewed", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const recent = db.recentlyViewed.find((item) => item.userId === req.user.id);
  const products = (recent?.productIds || [])
    .map((productId) => db.products.find((product) => product.id === productId))
    .filter(Boolean)
    .map(productForCustomer);
  res.json({ products });
}));

app.post("/api/recently-viewed/:productId", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const product = db.products.find((item) => item.id === req.params.productId);
  if (!product) return res.status(404).json({ message: "Product not found" });

  let recent = db.recentlyViewed.find((item) => item.userId === req.user.id);
  if (!recent) {
    recent = { userId: req.user.id, productIds: [], updatedAt: nowIso() };
    db.recentlyViewed.push(recent);
  }
  recent.productIds = [product.id, ...recent.productIds.filter((productId) => productId !== product.id)].slice(0, 12);
  recent.updatedAt = nowIso();
  await writeDb(db);
  res.json({ productIds: recent.productIds });
}));

app.post("/api/products/:id/reviews", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const product = db.products.find((item) => item.id === req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found" });

  const hasDeliveredOrder = db.orders.some((order) =>
    order.customerId === req.user.id &&
    order.status === "delivered" &&
    order.items.some((item) => item.productId === product.id)
  );

  if (!hasDeliveredOrder) {
    return res.status(403).json({ message: "Only delivered purchases can be reviewed" });
  }

  const rating = Math.min(5, Math.max(1, Number(req.body.rating || 5)));
  product.reviews = [
    ...(product.reviews || []).filter((review) => review.customerId !== req.user.id),
    {
      id: id("rev"),
      customerId: req.user.id,
      customerName: req.user.name,
      rating,
      comment: String(req.body.comment || "").trim(),
      createdAt: nowIso()
    }
  ];
  product.rating = Math.round((product.reviews.reduce((sum, review) => sum + review.rating, 0) / product.reviews.length) * 10) / 10;
  product.updatedAt = nowIso();
  await writeDb(db);

  res.status(201).json({ product: productForCustomer(product) });
}));

app.get("/api/coupons", asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({ coupons: db.coupons.filter((coupon) => coupon.active) });
}));

app.get("/api/cart", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  res.json({ cart: cartSummary(db, req.user.id) });
}));

app.post("/api/cart/items", ...customerOnly, asyncHandler(async (req, res) => {
  const { productId, quantity = 1 } = req.body;
  const db = await readDb();
  const product = db.products.find((item) => item.id === productId);
  if (!product) return res.status(404).json({ message: "Product not found" });

  const cart = findOrCreateCart(db, req.user.id);
  const current = cart.items.find((item) => item.productId === productId);
  const nextQuantity = Math.min(availableStock(product), (current?.quantity || 0) + Number(quantity));
  if (nextQuantity < 1) return res.status(409).json({ message: "Item is out of stock" });

  if (current) current.quantity = nextQuantity;
  else cart.items.push({ productId, quantity: nextQuantity });
  cart.updatedAt = nowIso();
  await writeDb(db);
  res.status(201).json({ cart: cartSummary(db, req.user.id) });
}));

app.patch("/api/cart/items/:productId", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const cart = findOrCreateCart(db, req.user.id);
  const item = cart.items.find((entry) => entry.productId === req.params.productId);
  if (!item) return res.status(404).json({ message: "Cart item not found" });

  const product = db.products.find((entry) => entry.id === item.productId);
  const quantity = Math.min(availableStock(product), Math.max(0, Number(req.body.quantity || 0)));
  if (quantity === 0) {
    cart.items = cart.items.filter((entry) => entry.productId !== req.params.productId);
  } else {
    item.quantity = quantity;
  }
  cart.updatedAt = nowIso();
  await writeDb(db);
  res.json({ cart: cartSummary(db, req.user.id) });
}));

app.delete("/api/cart/items/:productId", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const cart = findOrCreateCart(db, req.user.id);
  cart.items = cart.items.filter((entry) => entry.productId !== req.params.productId);
  cart.updatedAt = nowIso();
  await writeDb(db);
  res.json({ cart: cartSummary(db, req.user.id) });
}));

app.post("/api/cart/apply-coupon", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const cart = findOrCreateCart(db, req.user.id);
  const currentSummary = cartSummary(db, req.user.id);
  const coupon = validCoupon(db, req.body.code, currentSummary.subtotal);
  if (!coupon) return res.status(400).json({ message: "Coupon is invalid, expired, or below minimum order value" });

  cart.couponCode = coupon.code;
  cart.updatedAt = nowIso();
  await writeDb(db);
  res.json({ cart: cartSummary(db, req.user.id) });
}));

app.delete("/api/cart/coupon", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const cart = findOrCreateCart(db, req.user.id);
  cart.couponCode = null;
  cart.updatedAt = nowIso();
  await writeDb(db);
  res.json({ cart: cartSummary(db, req.user.id) });
}));

app.get("/api/wishlist", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  let wishlist = db.wishlists.find((item) => item.userId === req.user.id);
  if (!wishlist) {
    wishlist = { userId: req.user.id, productIds: [] };
    db.wishlists.push(wishlist);
    await writeDb(db);
  }
  const products = wishlist.productIds
    .map((productId) => db.products.find((product) => product.id === productId))
    .filter(Boolean)
    .map(productForCustomer);
  res.json({ productIds: wishlist.productIds, products });
}));

app.post("/api/wishlist/:productId", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const product = db.products.find((item) => item.id === req.params.productId);
  if (!product) return res.status(404).json({ message: "Product not found" });

  let wishlist = db.wishlists.find((item) => item.userId === req.user.id);
  if (!wishlist) {
    wishlist = { userId: req.user.id, productIds: [] };
    db.wishlists.push(wishlist);
  }

  if (wishlist.productIds.includes(product.id)) {
    wishlist.productIds = wishlist.productIds.filter((productId) => productId !== product.id);
  } else {
    wishlist.productIds.push(product.id);
  }
  await writeDb(db);
  res.json({ productIds: wishlist.productIds });
}));

app.post("/api/guest/orders", asyncHandler(async (req, res) => {
  const db = await readDb();
  const summary = cartSummaryFromRawItems(db, req.body.items, req.body.couponCode);
  if (!summary.items.length) return res.status(400).json({ message: "Cart is empty" });

  if (!isQrPaymentMethod(req.body.paymentMethod)) {
    return res.status(400).json({ message: "Only QR / UPI payment is available" });
  }

  const manualReference = String(req.body.manualReference || req.body.upiReference || "").trim();
  if (!manualReference || manualReference.length < 6) {
    return res.status(400).json({ message: "UPI reference number is required for QR payment" });
  }

  assertCheckoutStock(summary);

  const customerId = id("guest");
  const contact = normalizeCheckoutContact({
    customer: req.body.customer,
    address: req.body.address,
    fallback: { id: customerId, guest: true }
  });
  const createdAt = nowIso();
  const orderId = id("ord");
  const order = buildQrOrder({ orderId, customerId, contact, summary, manualReference, createdAt });

  applyOrderStock(db, summary, createdAt);
  db.orders.push(order);
  db.transactions.push(createAdvanceTransaction({
    order,
    customerId,
    amount: order.payment.advanceAmount,
    manualReference,
    createdAt
  }));
  const ownerNotifications = notifyOwners(db, {
    title: "Guest QR payment needs verification",
    message: `${contact.name} (${contact.phone}) submitted UPI reference ${manualReference} for ${order.id}.`,
    createdAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: customerId,
    action: "guest_order.created",
    entity: "order",
    entityId: order.id,
    createdAt
  });
  await persistAndDeliver(db, ownerNotifications);

  res.status(201).json({ order });
}));

app.post("/api/guest/orders/lookup", asyncHandler(async (req, res) => {
  const orderId = String(req.body.orderId || "").trim();
  const phoneDigits = String(req.body.phone || "").replace(/\D/g, "");
  if (!orderId || phoneDigits.length < 7) {
    return res.status(400).json({ message: "Order ID and phone number are required" });
  }

  const db = await readDb();
  const order = db.orders.find((item) => item.id === orderId);
  const orderPhoneDigits = String(order?.customer?.phone || "").replace(/\D/g, "");
  if (!order || !order.customer?.guest || orderPhoneDigits !== phoneDigits) {
    return res.status(404).json({ message: "Guest order not found" });
  }

  res.json({ order });
}));

app.post("/api/orders", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const cart = findOrCreateCart(db, req.user.id);
  const summary = cartSummary(db, req.user.id);
  if (!summary.items.length) return res.status(400).json({ message: "Cart is empty" });

  if (!isQrPaymentMethod(req.body.paymentMethod)) {
    return res.status(400).json({ message: "Only QR / UPI payment is available" });
  }

  const manualReference = String(req.body.manualReference || req.body.upiReference || "").trim();
  if (!manualReference || manualReference.length < 6) {
    return res.status(400).json({ message: "UPI reference number is required for QR payment" });
  }

  assertCheckoutStock(summary);

  const contact = normalizeCheckoutContact({
    customer: req.body.customer,
    address: req.body.address,
    fallback: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      phone: req.user.phone,
      address: req.user.addresses?.[0],
      guest: false
    }
  });
  const createdAt = nowIso();
  const orderId = id("ord");
  const order = buildQrOrder({ orderId, customerId: req.user.id, contact, summary, manualReference, createdAt });

  applyOrderStock(db, summary, createdAt);
  db.orders.push(order);
  cart.items = [];
  cart.couponCode = null;
  cart.updatedAt = createdAt;
  db.transactions.push(createAdvanceTransaction({
    order,
    customerId: req.user.id,
    amount: order.payment.advanceAmount,
    manualReference,
    createdAt
  }));
  const orderNotification = addOrderCustomerNotification(db, order, {
    title: "Order placed",
    message: `Your order ${order.id} is waiting for advance payment verification.`,
    createdAt
  });
  const ownerNotifications = notifyOwners(db, {
    title: "QR payment needs verification",
    message: `${contact.name} (${contact.phone}) submitted UPI reference ${manualReference} for ${order.id}.`,
    createdAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "order.created",
    entity: "order",
    entityId: order.id,
    createdAt
  });
  await persistAndDeliver(db, [orderNotification, ...ownerNotifications]);

  res.status(201).json({ order, cart: cartSummary(db, req.user.id) });
}));

app.post("/api/orders/:id/pay-balance", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const order = db.orders.find((item) => item.id === req.params.id && item.customerId === req.user.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (order.status !== "delivered") {
    return res.status(400).json({ message: "Balance payment is available after delivery" });
  }

  const amountDue = dueAmount(order);
  if (amountDue <= 0) return res.status(400).json({ message: "No balance payment is due" });

  if (!isQrPaymentMethod(req.body.paymentMethod)) {
    return res.status(400).json({ message: "Only QR / UPI payment is available" });
  }

  const method = "upi_qr";
  const manualReference = String(req.body.manualReference || req.body.upiReference || "").trim();
  const createdAt = nowIso();

  if (!manualReference || manualReference.length < 6) {
    return res.status(400).json({ message: "UPI reference number is required for balance payment" });
  }

  const transaction = {
    id: id("txn"),
    orderId: order.id,
    customerId: req.user.id,
    amount: amountDue,
    method,
    status: "pending",
    stage: "balance",
    gateway: "upi_qr",
    transactionId: null,
    reference: manualReference,
    createdAt,
    verifiedAt: null
  };
  db.transactions.push(transaction);

  order.payment.balanceStatus = "pending_verification";
  order.payment.status = "balance_pending_verification";
  order.payment.balanceReference = manualReference;

  order.updatedAt = createdAt;
  order.statusHistory.push({
    status: "balance_pending_verification",
    at: createdAt,
    note: `UPI reference ${manualReference}`
  });
  const ownerNotifications = notifyOwners(db, {
    title: "Balance QR payment needs verification",
    message: `${req.user.name} submitted balance reference ${manualReference} for ${order.id}.`,
    createdAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "order.balance_payment_submitted",
    entity: "order",
    entityId: order.id,
    createdAt
  });
  await persistAndDeliver(db, ownerNotifications);
  res.json({ order });
}));

app.get("/api/orders", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const orders = req.user.role === "owner" && isAllowedOwner(req.user)
    ? db.orders
    : db.orders.filter((order) => order.customerId === req.user.id);
  res.json({ orders: orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) });
}));

app.get("/api/orders/:id", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const order = db.orders.find((item) => item.id === req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (!assertOwnerOrSelf(req, order.customerId)) return res.status(403).json({ message: "Access denied" });
  res.json({ order });
}));

app.patch("/api/orders/:id/cancel", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const order = db.orders.find((item) => item.id === req.params.id && item.customerId === req.user.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (["delivered", "cancelled", "refunded"].includes(order.status)) {
    return res.status(400).json({ message: "This order can no longer be cancelled" });
  }

  order.status = "cancelled";
  order.updatedAt = nowIso();
  order.statusHistory.push({ status: "cancelled", at: order.updatedAt, note: req.body.reason || "" });
  if (paidAmount(order) > 0) {
    order.payment.status = "refund_pending";
  }
  for (const item of order.items) {
    const product = db.products.find((entry) => entry.id === item.productId);
    if (product) {
      product.stock += Number(item.quantity || 0);
      product.sold = Math.max(0, Number(product.sold || 0) - Number(item.quantity || 0));
    }
  }
  const ownerNotifications = notifyOwners(db, {
    title: "Order cancelled",
    message: `${req.user.name} cancelled ${order.id}. Review payment/refund status.`,
    createdAt: order.updatedAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "order.cancelled",
    entity: "order",
    entityId: order.id,
    createdAt: order.updatedAt
  });
  await persistAndDeliver(db, ownerNotifications);
  res.json({ order });
}));

app.post("/api/orders/:id/refund", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const order = db.orders.find((item) => item.id === req.params.id && item.customerId === req.user.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (!["delivered", "paid"].includes(order.status) || paidAmount(order) <= 0) {
    return res.status(400).json({ message: "Refund can be requested only after payment or delivery" });
  }

  order.status = "refund_requested";
  order.updatedAt = nowIso();
  order.statusHistory.push({ status: "refund_requested", at: order.updatedAt, note: req.body.reason || "" });
  const ownerNotifications = notifyOwners(db, {
    title: "Refund requested",
    message: `${req.user.name} requested a refund for ${order.id}.`,
    createdAt: order.updatedAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "refund.requested",
    entity: "order",
    entityId: order.id,
    createdAt: order.updatedAt
  });
  await persistAndDeliver(db, ownerNotifications);
  res.json({ order });
}));

app.get("/api/orders/:id/invoice", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const order = db.orders.find((item) => item.id === req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });
  if (!assertOwnerOrSelf(req, order.customerId)) return res.status(403).json({ message: "Access denied" });
  const customer = customerSnapshotForOrder(db, order);
  renderInvoicePdf(res, order, customer);
}));

app.get("/api/profile", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const user = db.users.find((item) => item.id === req.user.id);
  res.json({ user: publicUser(user) });
}));

app.put("/api/profile", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const user = db.users.find((item) => item.id === req.user.id);
  user.name = String(req.body.name || user.name).trim();
  user.phone = String(req.body.phone || user.phone || "").trim();
  await writeDb(db);
  res.json({ user: publicUser(user) });
}));

app.post("/api/profile/addresses", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const user = db.users.find((item) => item.id === req.user.id);
  const address = {
    id: id("addr"),
    label: String(req.body.label || "Address").trim(),
    line1: String(req.body.line1 || "").trim(),
    city: String(req.body.city || "").trim(),
    state: String(req.body.state || "").trim(),
    pincode: String(req.body.pincode || "").trim()
  };
  user.addresses = [...(user.addresses || []), address];
  await writeDb(db);
  res.status(201).json({ addresses: user.addresses });
}));

app.get("/api/notifications", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const notifications = db.notifications
    .filter((item) => item.userId === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ notifications });
}));

app.patch("/api/notifications/:id/read", authenticate, asyncHandler(async (req, res) => {
  const db = await readDb();
  const notification = db.notifications.find((item) => item.id === req.params.id);
  if (!notification) return res.status(404).json({ message: "Notification not found" });
  if (req.user.role !== "owner" && notification.userId !== req.user.id) {
    return res.status(403).json({ message: "Access denied" });
  }
  notification.read = true;
  notification.readAt = nowIso();
  await writeDb(db);
  res.json({ notification });
}));

app.get("/api/support/tickets", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const tickets = db.supportTickets
    .filter((ticket) => ticket.customerId === req.user.id)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  res.json({ tickets });
}));

app.post("/api/support/tickets", ...customerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const ticket = {
    id: id("ticket"),
    customerId: req.user.id,
    orderId: req.body.orderId || null,
    subject: String(req.body.subject || "Support request").trim(),
    message: String(req.body.message || "").trim(),
    status: "open",
    priority: req.body.priority || "medium",
    replies: [
      {
        by: "customer",
        message: String(req.body.message || "").trim(),
        createdAt: nowIso()
      }
    ],
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  db.supportTickets.push(ticket);
  const ownerNotifications = notifyOwners(db, {
    title: "New support ticket",
    message: `${req.user.name}: ${ticket.subject}`,
    createdAt: ticket.createdAt
  });
  await persistAndDeliver(db, ownerNotifications);
  res.status(201).json({ ticket });
}));

app.get("/api/owner/products", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({ products: db.products.map(productForOwner) });
}));

app.post("/api/owner/uploads/images", ...ownerOnly, asyncHandler(async (req, res) => {
  const files = Array.isArray(req.body?.images) ? req.body.images : [];
  const maxFiles = Math.max(1, Number(process.env.UPLOAD_MAX_FILES || 8));
  if (!files.length) return res.status(400).json({ message: "Select at least one image to upload" });
  if (files.length > maxFiles) return res.status(400).json({ message: `Upload ${maxFiles} images or fewer at one time` });

  const dir = path.join(uploadRoot, "products");
  await fs.mkdir(dir, { recursive: true });

  const uploaded = await Promise.all(files.map(async (file) => {
    const image = normalizeImageUpload(file);
    const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 10)}.${image.extension}`;
    const filePath = path.join(dir, fileName);
    await fs.writeFile(filePath, image.bytes);
    const relativeUrl = `/uploads/products/${fileName}`;
    return {
      url: uploadUrl(req, relativeUrl),
      path: relativeUrl,
      fileName,
      mimeType: image.mimeType,
      originalName: image.originalName,
      sizeBytes: image.bytes.length
    };
  }));

  const db = await readDb();
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "product.images_uploaded",
    entity: "upload",
    entityId: uploaded.map((item) => item.fileName).join(","),
    createdAt: nowIso()
  });
  await writeDb(db);
  res.status(201).json({ images: uploaded, urls: uploaded.map((item) => item.url) });
}));

app.post("/api/owner/products", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const product = normalizeProduct(req.body, { id: id("prod") });
  const missing = validateProductPayload(product);
  if (missing.length) return res.status(400).json({ message: `Missing fields: ${missing.join(", ")}` });

  db.products.unshift(product);
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "product.created",
    entity: "product",
    entityId: product.id,
    createdAt: nowIso()
  });
  await writeDb(db);
  res.status(201).json({ product: productForOwner(product) });
}));

app.put("/api/owner/products/:id", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const index = db.products.findIndex((item) => item.id === req.params.id);
  if (index === -1) return res.status(404).json({ message: "Product not found" });
  const product = normalizeProduct(req.body, db.products[index]);
  const missing = validateProductPayload(product);
  if (missing.length) return res.status(400).json({ message: `Missing fields: ${missing.join(", ")}` });

  db.products[index] = product;
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "product.updated",
    entity: "product",
    entityId: product.id,
    createdAt: nowIso()
  });
  await writeDb(db);
  res.json({ product: productForOwner(product) });
}));

app.delete("/api/owner/products/:id", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const exists = db.products.some((item) => item.id === req.params.id);
  if (!exists) return res.status(404).json({ message: "Product not found" });
  db.products = db.products.filter((item) => item.id !== req.params.id);
  db.carts.forEach((cart) => {
    cart.items = cart.items.filter((item) => item.productId !== req.params.id);
  });
  db.wishlists.forEach((wishlist) => {
    wishlist.productIds = wishlist.productIds.filter((productId) => productId !== req.params.id);
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "product.deleted",
    entity: "product",
    entityId: req.params.id,
    createdAt: nowIso()
  });
  await writeDb(db);
  res.status(204).end();
}));

app.patch("/api/owner/products/:id/inventory", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const product = db.products.find((item) => item.id === req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found" });
  product.stock = Math.max(0, Number(req.body.stock ?? product.stock));
  product.reservedStock = Math.max(0, Number(req.body.reservedStock ?? product.reservedStock));
  product.warehouse = req.body.warehouse ?? product.warehouse;
  product.supplier = req.body.supplier ?? product.supplier;
  product.expiry = req.body.expiry ?? product.expiry;
  product.updatedAt = nowIso();
  await writeDb(db);
  res.json({ product: productForOwner(product) });
}));

app.get("/api/owner/analytics", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json(calculateAnalytics(db));
}));

app.get("/api/owner/orders", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({ orders: db.orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) });
}));

app.patch("/api/owner/orders/:id/status", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const order = db.orders.find((item) => item.id === req.params.id);
  if (!order) return res.status(404).json({ message: "Order not found" });

  const status = String(req.body.status || "").trim();
  const allowed = ["payment_review", "placed", "paid", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "refund_requested", "refunded"];
  if (!allowed.includes(status)) return res.status(400).json({ message: "Unsupported order status" });
  if (["packed", "shipped", "out_for_delivery", "delivered"].includes(status) && order.payment?.advanceStatus !== "paid") {
    return res.status(400).json({ message: "Verify the 50% advance payment before fulfilling this order" });
  }

  order.status = status;
  order.updatedAt = nowIso();
  order.statusHistory.push({ status, at: order.updatedAt, note: req.body.note || "" });
  if (status === "refunded") {
    order.payment.status = "refunded";
    const transaction = db.transactions.find((item) => item.orderId === order.id);
    if (transaction) transaction.status = "refunded";
  }
  if (status === "delivered" && dueAmount(order) > 0 && order.payment.balanceStatus !== "paid") {
    order.payment.balanceStatus = "due";
    order.payment.status = "balance_due";
  }
  const notification = addOrderCustomerNotification(db, order, {
    title: "Order status updated",
    message: status === "delivered" && dueAmount(order) > 0
      ? `${order.id} is delivered. Please pay the remaining ${formatCurrency(dueAmount(order))}.`
      : `${order.id} is now ${statusTitle(status)}.`,
    createdAt: order.updatedAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "order.status_updated",
    entity: "order",
    entityId: order.id,
    createdAt: order.updatedAt
  });
  await persistAndDeliver(db, notification);
  res.json({ order });
}));

app.get("/api/owner/payments", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({
    payments: paymentRows(db),
    summary: {
      collected: db.transactions.filter((item) => item.status === "paid").reduce((sum, item) => sum + Number(item.amount || 0), 0),
      pending: db.transactions.filter((item) => item.status === "pending").length,
      failed: db.transactions.filter((item) => item.status === "failed").length,
      refunded: db.transactions.filter((item) => item.status === "refunded").length
    }
  });
}));

app.patch("/api/owner/payments/:id/status", ...ownerOnly, asyncHandler(async (req, res) => {
  const status = String(req.body.status || "").trim();
  if (!["paid", "failed"].includes(status)) {
    return res.status(400).json({ message: "Payment status must be paid or failed" });
  }

  const db = await readDb();
  const transaction = db.transactions.find((item) => item.id === req.params.id);
  if (!transaction) return res.status(404).json({ message: "Transaction not found" });
  if (transaction.status !== "pending") {
    return res.status(400).json({ message: "Only pending manual payments can be updated" });
  }

  const order = db.orders.find((item) => item.id === transaction.orderId);
  if (!order) return res.status(404).json({ message: "Order not found" });

  const updatedAt = nowIso();
  transaction.status = status;
  transaction.reviewedAt = updatedAt;
  transaction.reviewedBy = req.user.id;

  if (status === "paid") {
    transaction.verifiedAt = updatedAt;
    order.payment.paidAmount = Math.min(Number(order.total || 0), Number(order.payment.paidAmount || 0) + Number(transaction.amount || 0));
    order.payment.dueAmount = Math.max(0, Number(order.total || 0) - Number(order.payment.paidAmount || 0));
    if (transaction.stage === "advance") {
      order.payment.advanceStatus = "paid";
      if (order.status === "payment_review") {
        order.status = "paid";
        order.statusHistory.push({ status: "paid", at: updatedAt, note: "Advance QR payment verified" });
      }
    }
    if (transaction.stage === "balance") {
      order.payment.balanceStatus = "paid";
      order.statusHistory.push({ status: "balance_paid", at: updatedAt, note: "Balance QR payment verified" });
    }
    order.payment.status = paymentStatusFromAmounts(order);
  } else {
    if (transaction.stage === "advance") {
      order.payment.advanceStatus = "failed";
      order.payment.status = "advance_failed";
    }
    if (transaction.stage === "balance") {
      order.payment.balanceStatus = "failed";
      order.payment.status = "balance_failed";
    }
    order.statusHistory.push({ status: `${transaction.stage || "payment"}_payment_failed`, at: updatedAt, note: req.body.note || "Manual payment rejected" });
  }

  order.updatedAt = updatedAt;
  const notification = addOrderCustomerNotification(db, order, {
    title: status === "paid" ? "Payment verified" : "Payment verification failed",
    message: status === "paid"
      ? `${statusTitle(transaction.stage)} payment for ${order.id} has been verified.`
      : `${statusTitle(transaction.stage)} payment for ${order.id} could not be verified. Please contact support or resubmit payment.`,
    createdAt: updatedAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: `payment.${status}`,
    entity: "transaction",
    entityId: transaction.id,
    createdAt: updatedAt
  });
  await persistAndDeliver(db, notification);
  res.json({ transaction, order });
}));

app.get("/api/owner/refunds", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({ refunds: refundRows(db) });
}));

app.post("/api/owner/refunds/:orderId/approve", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const order = db.orders.find((item) => item.id === req.params.orderId);
  if (!order) return res.status(404).json({ message: "Order not found" });

  order.status = "refunded";
  order.payment.status = "refunded";
  order.payment.dueAmount = 0;
  order.updatedAt = nowIso();
  order.statusHistory.push({ status: "refunded", at: order.updatedAt, note: req.body.note || "Refund approved by owner" });
  const transaction = db.transactions.find((item) => item.orderId === order.id);
  if (transaction) {
    transaction.status = "refunded";
    transaction.refundedAt = order.updatedAt;
  }
  const notification = addOrderCustomerNotification(db, order, {
    title: "Refund approved",
    message: `Refund for ${order.id} has been approved.`,
    createdAt: order.updatedAt
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "refund.approved",
    entity: "order",
    entityId: order.id,
    createdAt: order.updatedAt
  });
  await persistAndDeliver(db, notification);
  res.json({ order });
}));

app.get("/api/owner/invoices", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({ invoices: invoiceRows(db) });
}));

app.get("/api/owner/support/tickets", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  const customers = customerMap(db);
  const tickets = db.supportTickets
    .map((ticket) => ({
      ...ticket,
      customerName: customers.get(ticket.customerId)?.name || "Unknown customer",
      customerEmail: customers.get(ticket.customerId)?.email || ""
    }))
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  res.json({ tickets });
}));

app.patch("/api/owner/support/tickets/:id", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const ticket = db.supportTickets.find((item) => item.id === req.params.id);
  if (!ticket) return res.status(404).json({ message: "Ticket not found" });

  ticket.status = req.body.status || ticket.status;
  ticket.priority = req.body.priority || ticket.priority || "medium";
  ticket.updatedAt = nowIso();
  let supportNotification = null;
  if (req.body.reply) {
    ticket.replies = [
      ...(ticket.replies || []),
      {
        by: "owner",
        message: String(req.body.reply).trim(),
        createdAt: ticket.updatedAt
      }
    ];
    supportNotification = addNotification(db, {
      userId: ticket.customerId,
      title: "Support replied",
      message: `Your ticket ${ticket.id} has a new reply.`,
      createdAt: ticket.updatedAt
    });
  }
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "support.updated",
    entity: "supportTicket",
    entityId: ticket.id,
    createdAt: ticket.updatedAt
  });
  await persistAndDeliver(db, supportNotification ? [supportNotification] : []);
  res.json({ ticket });
}));

app.post("/api/owner/notifications", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const target = req.body.userId || "all-customers";
  const customers = db.users.filter((user) => user.role === "customer");
  const recipients = target === "all-customers"
    ? customers
    : customers.filter((customer) => customer.id === target);
  const createdAt = nowIso();
  const notifications = recipients.map((customer) => addNotification(db, {
    userId: customer.id,
    title: String(req.body.title || "Store update").trim(),
    message: String(req.body.message || "").trim(),
    createdAt
  }));
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "notification.sent",
    entity: "notification",
    entityId: target,
    createdAt
  });
  await persistAndDeliver(db, notifications);
  res.status(201).json({ notifications });
}));

app.get("/api/owner/reports/summary", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({
    analytics: calculateAnalytics(db),
    payments: paymentRows(db).slice(0, 20),
    refunds: refundRows(db),
    invoices: invoiceRows(db).slice(0, 20),
    health: dashboardHealth(db),
    auditLogs: db.auditLogs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 50)
  });
}));

app.get("/api/owner/health", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json(dashboardHealth(db));
}));

app.get("/api/owner/backups", ...ownerOnly, (_req, res) => {
  res.json(backupStatus());
});

app.post("/api/owner/backups", ...ownerOnly, asyncHandler(async (req, res) => {
  const backup = await runBackup(req.body?.reason || `manual:${req.user.id}`);
  res.status(201).json({ backup });
}));

app.get("/api/owner/customers", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  const customers = Array.from(customerMap(db).values())
    .map((customer) => {
      const orders = db.orders.filter((order) => order.customerId === customer.id);
      return {
        ...customer,
        ordersCount: orders.length,
        revenue: orders.reduce((sum, order) => sum + Number(order.total || 0), 0),
        lastOrderAt: [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0]?.createdAt || null
      };
    })
    .sort((a, b) => new Date(b.lastOrderAt || 0) - new Date(a.lastOrderAt || 0));
  res.json({ customers });
}));

app.get("/api/owner/coupons", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.json({ coupons: db.coupons });
}));

app.post("/api/owner/coupons", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const code = String(req.body.code || "").toUpperCase().trim();
  if (!code) return res.status(400).json({ message: "Coupon code required" });
  if (db.coupons.some((coupon) => coupon.code === code)) {
    return res.status(409).json({ message: "Coupon already exists" });
  }

  const coupon = {
    code,
    label: String(req.body.label || code).trim(),
    discountType: req.body.discountType === "fixed" ? "fixed" : "percentage",
    value: Number(req.body.value || 0),
    minOrder: Number(req.body.minOrder || 0),
    maxDiscount: Number(req.body.maxDiscount || req.body.value || 0),
    active: req.body.active !== false,
    expiresAt: req.body.expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
  };
  db.coupons.push(coupon);
  await writeDb(db);
  res.status(201).json({ coupon });
}));

app.patch("/api/owner/coupons/:code", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const coupon = db.coupons.find((item) => item.code === String(req.params.code).toUpperCase());
  if (!coupon) return res.status(404).json({ message: "Coupon not found" });

  if (req.body.active !== undefined) coupon.active = Boolean(req.body.active);
  if (req.body.label !== undefined) coupon.label = String(req.body.label).trim();
  if (req.body.value !== undefined) coupon.value = Number(req.body.value);
  if (req.body.minOrder !== undefined) coupon.minOrder = Number(req.body.minOrder);
  if (req.body.maxDiscount !== undefined) coupon.maxDiscount = Number(req.body.maxDiscount);
  if (req.body.expiresAt !== undefined) coupon.expiresAt = req.body.expiresAt;

  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "coupon.updated",
    entity: "coupon",
    entityId: coupon.code,
    createdAt: nowIso()
  });
  await writeDb(db);
  res.json({ coupon });
}));

app.delete("/api/owner/coupons/:code", ...ownerOnly, asyncHandler(async (req, res) => {
  const db = await readDb();
  const code = String(req.params.code).toUpperCase();
  const exists = db.coupons.some((coupon) => coupon.code === code);
  if (!exists) return res.status(404).json({ message: "Coupon not found" });

  db.coupons = db.coupons.filter((coupon) => coupon.code !== code);
  db.carts.forEach((cart) => {
    if (cart.couponCode === code) cart.couponCode = null;
  });
  db.auditLogs.push({
    id: id("audit"),
    actorId: req.user.id,
    action: "coupon.deleted",
    entity: "coupon",
    entityId: code,
    createdAt: nowIso()
  });
  await writeDb(db);
  res.status(204).end();
}));

app.get("/api/owner/reports/orders.csv", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.header("Content-Type", "text/csv");
  res.header("Content-Disposition", "attachment; filename=\"orders-report.csv\"");
  res.send(exportOrdersCsv(db.orders));
}));

app.get("/api/owner/reports/products.csv", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  res.header("Content-Type", "text/csv");
  res.header("Content-Disposition", "attachment; filename=\"products-inventory-report.csv\"");
  res.send(exportProductsCsv(db.products));
}));

app.get("/api/owner/reports/payments.csv", ...ownerOnly, asyncHandler(async (_req, res) => {
  const db = await readDb();
  const rows = [
    ["Transaction ID", "Order ID", "Customer", "Email", "Phone", "Amount", "Method", "Status", "Gateway", "Date"],
    ...paymentRows(db).map((payment) => [
      payment.id,
      payment.orderId,
      payment.customerName,
      payment.customerEmail,
      payment.customerPhone,
      payment.amount,
      payment.method,
      payment.status,
      payment.gateway || "upi_qr",
      payment.createdAt
    ])
  ];
  res.header("Content-Type", "text/csv");
  res.header("Content-Disposition", "attachment; filename=\"payments-report.csv\"");
  res.send(rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n"));
}));

app.use(express.static(distPath, { index: false }));
app.get(/.*/, asyncHandler(async (_req, res, next) => {
  if (process.env.NODE_ENV === "production") {
    return sendIndexHtml(res);
  }
  next();
}));

if (sentryEnabled) {
  Sentry.setupExpressErrorHandler(app);
}

app.use((err, req, res, _next) => {
  logger.error("request_error", {
    requestId: req.id,
    method: req.method,
    path: req.originalUrl,
    status: err.status || 500,
    error: err.message,
    stack: process.env.NODE_ENV === "production" ? undefined : err.stack
  });
  res.status(err.status || 500).json({
    message: process.env.NODE_ENV === "production" && !err.status
      ? "Something went wrong"
      : err.message || "Something went wrong"
  });
});

await ensureDb();
await syncAssignedOwnersFromStore();
scheduleDailyBackups();

if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    logger.info("server_started", {
      port,
      environment: process.env.NODE_ENV || "development",
      database: dataStoreInfo().mode,
      backups: backupStatus().enabled
    });
  });
}

export default app;
