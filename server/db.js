import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(__dirname, "data", "db.json");
const dataDir = path.dirname(dbPath);
const usePostgres = Boolean(process.env.DATABASE_URL);
const { Pool } = pg;
let pool;
let ensurePromise;

const now = new Date().toISOString();
const advancePercent = 50;

function splitPayment(total) {
  const advanceAmount = Math.ceil(Number(total || 0) * (advancePercent / 100));
  return {
    advanceAmount,
    balanceAmount: Math.max(0, Number(total || 0) - advanceAmount)
  };
}

const productImages = {
  backpack: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=80",
  laptop: "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=900&q=80",
  headphones: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80",
  shoes: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=80",
  skincare: "https://images.unsplash.com/photo-1556228578-8c89e6adf883?auto=format&fit=crop&w=900&q=80",
  lamp: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=900&q=80",
  chair: "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=900&q=80",
  watch: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80",
  phone: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80",
  fitness: "https://images.unsplash.com/photo-1601925260368-ae2f83cf8b7f?auto=format&fit=crop&w=900&q=80"
};

function product(id, overrides) {
  return {
    id,
    name: "",
    description: "",
    price: 0,
    discount: 0,
    category: "General",
    subcategory: "Featured",
    brand: "StudentCart",
    stock: 100,
    reservedStock: 0,
    warehouse: "Delhi NCR Hub",
    supplier: "Prime Supplier",
    expiry: "",
    sku: `SKU-${id.toUpperCase()}`,
    barcode: `89000${Math.floor(Math.random() * 900000 + 100000)}`,
    weight: "1 kg",
    dimensions: "20 x 20 x 10 cm",
    images: [],
    rating: 4.4,
    reviews: [],
    sold: 0,
    tags: [],
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

function order(id, customerId, items, overrides = {}) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const tax = Math.round(subtotal * 0.05);
  const deliveryFee = subtotal > 999 ? 0 : 39;
  const total = subtotal + tax + deliveryFee;

  return {
    id,
    customerId,
    items,
    subtotal,
    discountTotal: 0,
    tax,
    deliveryFee,
    total,
    status: "delivered",
    statusHistory: [
      { status: "placed", at: "2026-07-15T09:45:00.000Z" },
      { status: "packed", at: "2026-07-15T10:10:00.000Z" },
      { status: "shipped", at: "2026-07-15T12:00:00.000Z" },
      { status: "delivered", at: "2026-07-15T17:20:00.000Z" }
    ],
    payment: {
      method: "upi_qr",
      status: "paid",
      transactionId: `upi_seed_${id}`,
      upiReference: `UPI-SEED-${id.toUpperCase()}`,
      advanceAmount: Math.ceil(total * (advancePercent / 100)),
      balanceAmount: total - Math.ceil(total * (advancePercent / 100)),
      paidAmount: total,
      dueAmount: 0,
      advanceStatus: "paid",
      balanceStatus: "paid"
    },
    couponCode: null,
    address: {
      label: "Home",
      line1: "221B Green Avenue",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001"
    },
    invoiceNumber: `INV-2026-${id.toUpperCase()}`,
    createdAt: "2026-07-15T09:45:00.000Z",
    updatedAt: "2026-07-15T17:20:00.000Z",
    ...overrides
  };
}

export async function createSeedData() {
  const ownerHash = await bcrypt.hash(process.env.INITIAL_OWNER_PASSWORD || "Shraddheyam", 10);
  const customerHash = await bcrypt.hash("Customer@123", 10);

  const products = [
    product("p-mango", {
      name: "Urban Travel Backpack",
      description: "Water-resistant daily backpack with laptop sleeve, organizer pockets, and travel-ready storage.",
      price: 2499,
      discount: 18,
      category: "Fashion",
      subcategory: "Bags",
      brand: "UrbanCarry",
      stock: 72,
      reservedStock: 4,
      warehouse: "Mumbai Lifestyle Hub",
      supplier: "UrbanCarry Distribution",
      expiry: "",
      weight: "850 g",
      images: [productImages.backpack],
      rating: 4.8,
      sold: 246,
      tags: ["travel", "office", "college"]
    }),
    product("p-laptop", {
      name: "AeroBook 14 Pro",
      description: "Lightweight productivity laptop with 16GB RAM, 512GB SSD, and all-day battery.",
      price: 68990,
      discount: 12,
      category: "Electronics",
      subcategory: "Laptops",
      brand: "Aero",
      stock: 18,
      reservedStock: 2,
      warehouse: "Bengaluru Electronics Hub",
      supplier: "TechNova Distribution",
      weight: "1.35 kg",
      dimensions: "31 x 22 x 1.6 cm",
      images: [productImages.laptop],
      rating: 4.6,
      sold: 89,
      tags: ["work", "student", "fast"]
    }),
    product("p-headphones", {
      name: "BassCore ANC Headphones",
      description: "Wireless over-ear headphones with active noise cancellation and 40-hour playback.",
      price: 7999,
      discount: 25,
      category: "Electronics",
      subcategory: "Audio",
      brand: "BassCore",
      stock: 46,
      warehouse: "Delhi NCR Hub",
      supplier: "SoundKart",
      images: [productImages.headphones],
      rating: 4.5,
      sold: 171,
      tags: ["wireless", "music", "travel"]
    }),
    product("p-shoes", {
      name: "RoadFlex Running Shoes",
      description: "Breathable running shoes with responsive cushioning for everyday training.",
      price: 4299,
      discount: 30,
      category: "Fashion",
      subcategory: "Footwear",
      brand: "RoadFlex",
      stock: 8,
      reservedStock: 1,
      warehouse: "Pune Apparel Hub",
      supplier: "StrideWorks",
      weight: "700 g",
      images: [productImages.shoes],
      rating: 4.3,
      sold: 132,
      tags: ["fitness", "men", "women"]
    }),
    product("p-skincare", {
      name: "HydraGlow Vitamin C Serum",
      description: "Daily brightening serum with vitamin C, hyaluronic acid, and niacinamide.",
      price: 1299,
      discount: 20,
      category: "Beauty",
      subcategory: "Skincare",
      brand: "HydraGlow",
      stock: 61,
      expiry: "2027-01-01",
      warehouse: "Gurugram Beauty Hub",
      supplier: "GlowLabs",
      weight: "30 ml",
      images: [productImages.skincare],
      rating: 4.7,
      sold: 203,
      tags: ["beauty", "daily", "serum"]
    }),
    product("p-rice", {
      name: "LumaDesk LED Lamp",
      description: "Dimmable LED desk lamp with touch controls, reading mode, and a compact metal body.",
      price: 1899,
      discount: 10,
      category: "Home",
      subcategory: "Lighting",
      brand: "LumaDesk",
      stock: 120,
      warehouse: "Delhi NCR Hub",
      supplier: "BrightHome Supply",
      weight: "900 g",
      images: [productImages.lamp],
      rating: 4.4,
      sold: 310,
      tags: ["desk", "study", "home-office"]
    }),
    product("p-chair", {
      name: "ErgoNest Office Chair",
      description: "Mesh ergonomic chair with adjustable lumbar support and smooth recline.",
      price: 11999,
      discount: 16,
      category: "Home",
      subcategory: "Furniture",
      brand: "ErgoNest",
      stock: 13,
      warehouse: "Noida Home Hub",
      supplier: "HomeCraft",
      weight: "14 kg",
      dimensions: "63 x 62 x 108 cm",
      images: [productImages.chair],
      rating: 4.5,
      sold: 64,
      tags: ["office", "work", "comfort"]
    }),
    product("p-watch", {
      name: "PulseFit Smart Watch",
      description: "AMOLED smartwatch with health tracking, GPS, and seven-day battery life.",
      price: 5999,
      discount: 22,
      category: "Electronics",
      subcategory: "Wearables",
      brand: "PulseFit",
      stock: 34,
      warehouse: "Bengaluru Electronics Hub",
      supplier: "WearTech",
      images: [productImages.watch],
      rating: 4.2,
      sold: 118,
      tags: ["fitness", "wearable", "gps"]
    }),
    product("p-phone", {
      name: "Nova X5 5G",
      description: "5G smartphone with 120Hz display, 50MP camera, and fast charging.",
      price: 24999,
      discount: 15,
      category: "Electronics",
      subcategory: "Mobiles",
      brand: "Nova",
      stock: 24,
      warehouse: "Chennai Mobility Hub",
      supplier: "MobileMax",
      images: [productImages.phone],
      rating: 4.6,
      sold: 156,
      tags: ["phone", "camera", "5g"]
    }),
    product("p-coffee", {
      name: "CoreBalance Yoga Mat",
      description: "Anti-skid fitness mat with cushioned support for yoga, pilates, and home workouts.",
      price: 1499,
      discount: 8,
      category: "Sports",
      subcategory: "Fitness",
      brand: "CoreBalance",
      stock: 7,
      expiry: "",
      warehouse: "Bengaluru Sports Hub",
      supplier: "FitLife Supply",
      weight: "1.1 kg",
      images: [productImages.fitness],
      rating: 4.8,
      sold: 97,
      tags: ["fitness", "yoga", "home-workout"]
    })
  ];

  const customerId = "u-customer";
  const seededOrders = [
    order("o-1001", customerId, [
      { productId: "p-mango", name: "Urban Travel Backpack", quantity: 2, price: 2049, category: "Fashion" },
      { productId: "p-rice", name: "LumaDesk LED Lamp", quantity: 1, price: 1709, category: "Home" }
    ], { createdAt: "2026-07-16T09:45:00.000Z", updatedAt: "2026-07-16T17:20:00.000Z" }),
    order("o-1002", customerId, [
      { productId: "p-headphones", name: "BassCore ANC Headphones", quantity: 1, price: 5999, category: "Electronics" }
    ], { createdAt: "2026-07-17T11:30:00.000Z", updatedAt: "2026-07-17T18:00:00.000Z" }),
    order("o-1003", customerId, [
      { productId: "p-skincare", name: "HydraGlow Vitamin C Serum", quantity: 2, price: 1039, category: "Beauty" },
      { productId: "p-coffee", name: "CoreBalance Yoga Mat", quantity: 1, price: 1379, category: "Sports" }
    ], { createdAt: "2026-07-18T14:05:00.000Z", updatedAt: "2026-07-18T19:35:00.000Z" })
  ];

  return {
    users: [
      {
        id: "u-owner",
        name: "Subhalaxmi Owner",
        email: "subhalaxmia294@gmail.com",
        passwordHash: ownerHash,
        role: "owner",
        phone: "+91 90000 10001",
        addresses: [],
        refreshTokens: [],
        createdAt: now
      },
      {
        id: "u-owner-2",
        name: "Shraddheyam Rout",
        email: "shraddheyamrout@gmail.com",
        passwordHash: ownerHash,
        role: "owner",
        phone: "+91 90000 10002",
        addresses: [],
        refreshTokens: [],
        createdAt: now
      },
      {
        id: customerId,
        name: "Customer User",
        email: "customer@studentcart.test",
        passwordHash: customerHash,
        role: "customer",
        phone: "+91 90000 20002",
        addresses: [
          {
            id: "addr-home",
            label: "Home",
            line1: "221B Green Avenue",
            city: "Bengaluru",
            state: "Karnataka",
            pincode: "560001"
          }
        ],
        refreshTokens: [],
        createdAt: now
      }
    ],
    products,
    carts: [
      {
        userId: customerId,
        items: [
          { productId: "p-mango", quantity: 1 },
          { productId: "p-coffee", quantity: 2 }
        ],
        couponCode: "WELCOME10",
        updatedAt: now
      }
    ],
    wishlists: [
      {
        userId: customerId,
        productIds: ["p-laptop", "p-skincare"]
      }
    ],
    orders: seededOrders,
    coupons: [
      {
        code: "WELCOME10",
        label: "Welcome marketplace offer",
        discountType: "percentage",
        value: 10,
        minOrder: 499,
        maxDiscount: 150,
        active: true,
        expiresAt: "2026-12-31T23:59:59.000Z"
      },
      {
        code: "MEGA250",
        label: "Mega marketplace deal",
        discountType: "fixed",
        value: 250,
        minOrder: 2499,
        maxDiscount: 250,
        active: true,
        expiresAt: "2026-12-31T23:59:59.000Z"
      }
    ],
    notifications: [
      {
        id: "n-1",
        userId: customerId,
        title: "Order delivered",
        message: "Your latest marketplace order was delivered successfully.",
        read: false,
        createdAt: "2026-07-18T19:35:00.000Z"
      },
      {
        id: "n-owner-1",
        userId: "u-owner",
        title: "Low stock alert",
        message: "RoadFlex Running Shoes and CoreBalance Yoga Mat need restocking.",
        read: false,
        createdAt: "2026-07-18T20:00:00.000Z"
      },
      {
        id: "n-owner-2",
        userId: "u-owner-2",
        title: "Low stock alert",
        message: "RoadFlex Running Shoes and CoreBalance Yoga Mat need restocking.",
        read: false,
        createdAt: "2026-07-18T20:00:00.000Z"
      }
    ],
    supportTickets: [
      {
        id: "ticket-1001",
        customerId,
        orderId: "o-1002",
        subject: "Need delivery invoice copy",
        message: "Please share the invoice for my headphones order.",
        status: "open",
        priority: "medium",
        replies: [
          {
            by: "customer",
            message: "Please share the invoice for my headphones order.",
            createdAt: "2026-07-18T08:30:00.000Z"
          }
        ],
        createdAt: "2026-07-18T08:30:00.000Z",
        updatedAt: "2026-07-18T08:30:00.000Z"
      }
    ],
    transactions: seededOrders.map((seededOrder) => ({
      id: `txn_${seededOrder.id}`,
      orderId: seededOrder.id,
      customerId,
      amount: seededOrder.total,
      method: seededOrder.payment.method,
      status: seededOrder.payment.status,
      gateway: "upi_qr",
      reference: seededOrder.payment.upiReference || seededOrder.payment.transactionId,
      createdAt: seededOrder.createdAt
    })),
    recentlyViewed: [
      {
        userId: customerId,
        productIds: ["p-phone", "p-chair", "p-mango"],
        updatedAt: now
      }
    ],
    auditLogs: [
      {
        id: "audit-1001",
        actorId: "u-owner",
        action: "seed.created",
        entity: "system",
        entityId: "studentcart",
        createdAt: now
      }
    ],
    siteSettings: {
      storeName: "StudentCart",
      deliveryPromise: "8-18 min",
      supportEmail: "support@studentcart.test",
      currency: "INR"
    }
  };
}

function normalizeDb(db) {
  const defaults = {
    users: [],
    products: [],
    carts: [],
    wishlists: [],
    orders: [],
    coupons: [],
    notifications: [],
    supportTickets: [],
    transactions: [],
    recentlyViewed: [],
    auditLogs: [],
    siteSettings: {
      storeName: "StudentCart",
      deliveryPromise: "8-18 min",
      supportEmail: "support@studentcart.test",
      currency: "INR"
    }
  };

  const normalized = { ...defaults, ...db };
  normalized.siteSettings = { ...defaults.siteSettings, ...(db.siteSettings || {}) };
  normalized.products = normalized.products.map((productItem) => ({
    reviews: [],
    tags: [],
    sold: 0,
    reservedStock: 0,
    ...productItem
  }));
  normalized.users = normalized.users.map((user) => ({
    addresses: [],
    refreshTokens: [],
    ...user
  }));
  normalized.orders = normalized.orders.map((orderItem) => ({
    statusHistory: [],
    discountTotal: 0,
    tax: 0,
    deliveryFee: 0,
    ...orderItem,
    payment: (() => {
      const total = Number(orderItem.total || 0);
      const split = splitPayment(total);
      const payment = {
        method: "upi_qr",
        status: "paid",
        transactionId: null,
        upiReference: "",
        ...(orderItem.payment || {})
      };
      const paidAmount = Number(payment.paidAmount ?? (payment.status === "paid" ? total : 0));
      return {
        ...payment,
        advanceAmount: Number(payment.advanceAmount ?? split.advanceAmount),
        balanceAmount: Number(payment.balanceAmount ?? split.balanceAmount),
        paidAmount,
        dueAmount: Number(payment.dueAmount ?? Math.max(0, total - paidAmount)),
        advanceStatus: payment.advanceStatus || (paidAmount >= split.advanceAmount ? "paid" : "due"),
        balanceStatus: payment.balanceStatus || (paidAmount >= total ? "paid" : "due_after_delivery")
      };
    })()
  }));

  if (!normalized.transactions.length && normalized.orders.length) {
    normalized.transactions = normalized.orders.map((orderItem) => ({
      id: `txn_${orderItem.id}`,
      orderId: orderItem.id,
      customerId: orderItem.customerId,
      amount: orderItem.total,
      method: orderItem.payment?.method || "upi_qr",
      status: orderItem.payment?.status || "paid",
      gateway: "upi_qr",
      reference: orderItem.payment?.upiReference || orderItem.payment?.transactionId || "",
      createdAt: orderItem.createdAt
    }));
  }

  if (!normalized.supportTickets.length) {
    const customer = normalized.users.find((user) => user.role === "customer");
    const orderItem = normalized.orders.find((order) => order.customerId === customer?.id);
    if (customer) {
      normalized.supportTickets = [
        {
          id: "ticket-sample",
          customerId: customer.id,
          orderId: orderItem?.id || null,
          subject: "Invoice and delivery help",
          message: "Please confirm my invoice and delivery details.",
          status: "open",
          priority: "medium",
          replies: [
            {
              by: "customer",
              message: "Please confirm my invoice and delivery details.",
              createdAt: orderItem?.createdAt || now
            }
          ],
          createdAt: orderItem?.createdAt || now,
          updatedAt: orderItem?.createdAt || now
        }
      ];
    }
  }

  if (!normalized.recentlyViewed.length) {
    const customer = normalized.users.find((user) => user.role === "customer");
    if (customer) {
      normalized.recentlyViewed = [
        {
          userId: customer.id,
          productIds: normalized.products.slice(0, 4).map((productItem) => productItem.id),
          updatedAt: now
        }
      ];
    }
  }

  return normalized;
}

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    const shouldUseSsl = process.env.POSTGRES_SSL === "true" || (process.env.NODE_ENV === "production" && process.env.POSTGRES_SSL !== "false");
    const normalizedConnectionString = shouldUseSsl
      ? String(connectionString || "").replace(/[?&]sslmode=(require|prefer|verify-ca)(&|$)/, (match, _mode, suffix) => suffix === "&" ? "?" : "")
      : connectionString;
    pool = new Pool({
      connectionString: normalizedConnectionString,
      ssl: shouldUseSsl
        ? { rejectUnauthorized: false }
        : undefined,
      max: Number(process.env.POSTGRES_POOL_MAX || 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000
    });
  }
  return pool;
}

async function ensureFileDb() {
  await fs.mkdir(dataDir, { recursive: true });
  if (!existsSync(dbPath)) {
    const seed = await createSeedData();
    await fs.writeFile(dbPath, JSON.stringify(seed, null, 2));
  }
}

async function ensurePostgresDb() {
  const client = await getPool().connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_state (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const result = await client.query("SELECT id FROM app_state WHERE id = $1", ["studentcart"]);
    if (!result.rowCount) {
      const seed = await createSeedData();
      await client.query(
        "INSERT INTO app_state (id, data) VALUES ($1, $2::jsonb)",
        ["studentcart", JSON.stringify(seed)]
      );
    }
  } finally {
    client.release();
  }
}

export async function ensureDb() {
  if (!ensurePromise) {
    ensurePromise = usePostgres ? ensurePostgresDb() : ensureFileDb();
  }
  return ensurePromise;
}

export async function readDb() {
  await ensureDb();
  if (usePostgres) {
    const result = await getPool().query("SELECT data FROM app_state WHERE id = $1", ["studentcart"]);
    if (!result.rowCount) {
      ensurePromise = null;
      await ensureDb();
      return readDb();
    }
    return normalizeDb(result.rows[0].data);
  }
  const raw = await fs.readFile(dbPath, "utf8");
  const db = normalizeDb(JSON.parse(raw));
  return db;
}

export async function writeDb(db) {
  if (usePostgres) {
    await ensureDb();
    await getPool().query(
      `INSERT INTO app_state (id, data, updated_at)
       VALUES ($1, $2::jsonb, now())
       ON CONFLICT (id)
       DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      ["studentcart", JSON.stringify(normalizeDb(db))]
    );
    return;
  }
  await fs.writeFile(dbPath, JSON.stringify(db, null, 2));
}

export function dataStoreInfo() {
  return usePostgres
    ? { mode: "postgres", table: "app_state" }
    : { mode: "json-file", path: dbPath };
}

export function publicUser(user) {
  if (!user) return null;
  const { passwordHash, refreshTokens, resetOtp, resetOtpExpiresAt, ...safeUser } = user;
  return safeUser;
}
