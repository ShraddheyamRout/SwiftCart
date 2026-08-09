import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";

process.env.NODE_ENV = "test";
process.env.PORT = "0";
const testDataDir = path.join(os.tmpdir(), `studentcart-test-${Date.now()}`);
process.env.DATA_FILE = path.join(testDataDir, "db.json");
process.env.DATABASE_URL = "";
process.env.INITIAL_OWNER_PASSWORD = "Shraddheyam";
process.env.METRICS_TOKEN = "";
process.env.SENTRY_DSN = "";
process.env.BACKUP_DIR = path.join(testDataDir, "backups");
process.env.UPLOAD_DIR = path.join(testDataDir, "uploads");
process.env.ENABLE_DAILY_BACKUPS = "false";

const { default: app } = await import("../index.js");

let server;
let baseUrl;
const ownerEmail = "subhalaxmia294@gmail.com";
const secondOwnerEmail = "shraddheyamrout@gmail.com";
const ownerPassword = "Shraddheyam";

function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    body: options.body && typeof options.body !== "string" ? JSON.stringify(options.body) : options.body
  });
}

async function login(email, password) {
  const response = await request("/api/auth/login", {
    method: "POST",
    body: { email, password }
  });
  assert.equal(response.status, 200);
  return response.json();
}

before(() => {
  server = app.listen(0);
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(testDataDir, { recursive: true, force: true });
});

describe("StudentCart API", () => {
  it("returns health status", async () => {
    const response = await request("/api/health");
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.ok, true);
  });

  it("lets customers browse products and blocks owner analytics", async () => {
    const session = await login("customer@studentcart.test", "Customer@123");
    const products = await request("/api/products", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(products.status, 200);

    const analytics = await request("/api/owner/analytics", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(analytics.status, 403);
  });

  it("blocks public owner signup", async () => {
    const response = await request("/api/auth/signup/owner", {
      method: "POST",
      body: {
        name: "Unauthorized Owner",
        email: "owner2@studentcart.test",
        password: "Customer@123"
      }
    });
    assert.equal(response.status, 403);
    const data = await response.json();
    assert.match(data.message, /Owner signup is disabled/);
  });

  it("repairs assigned owner accounts in an existing database", async () => {
    const raw = JSON.parse(await fs.readFile(process.env.DATA_FILE, "utf8"));
    const owner = raw.users.find((user) => user.email === ownerEmail);
    owner.role = "customer";
    owner.passwordHash = await bcrypt.hash("WrongLivePassword123", 10);
    owner.refreshTokens = ["stale-token"];
    await fs.writeFile(process.env.DATA_FILE, JSON.stringify(raw, null, 2));

    const session = await login(ownerEmail, ownerPassword);
    assert.equal(session.user.role, "owner");

    const response = await request("/api/owner/analytics", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(response.status, 200);
  });

  it("supports customer signup and server-side logout", async () => {
    const email = `customer-${Date.now()}@studentcart.test`;
    const signup = await request("/api/auth/signup/customer", {
      method: "POST",
      body: {
        name: "Real Customer",
        email,
        password: "Customer@123",
        phone: "9999999999"
      }
    });
    assert.equal(signup.status, 201);
    const session = await signup.json();

    const profile = await request("/api/profile", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(profile.status, 200);

    const logout = await request("/api/auth/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: { refreshToken: session.refreshToken }
    });
    assert.equal(logout.status, 204);

    const refresh = await request("/api/auth/refresh", {
      method: "POST",
      body: { refreshToken: session.refreshToken }
    });
    assert.equal(refresh.status, 401);
  });

  it("lets owners access analytics", async () => {
    const session = await login(ownerEmail, ownerPassword);
    const response = await request("/api/owner/analytics", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(data.summary.ordersCount >= 1);

    const secondSession = await login(secondOwnerEmail, ownerPassword);
    const secondResponse = await request("/api/owner/analytics", {
      headers: { Authorization: `Bearer ${secondSession.accessToken}` }
    });
    assert.equal(secondResponse.status, 200);
  });

  it("exposes operational metrics in test mode", async () => {
    const response = await request("/api/metrics");
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.match(text, /studentcart_orders_total/);
    assert.match(text, /studentcart_database_postgres_enabled 0/);
  });

  it("lets owners inspect and create backups", async () => {
    const session = await login(ownerEmail, ownerPassword);
    const statusResponse = await request("/api/owner/backups", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(statusResponse.status, 200);
    const status = await statusResponse.json();
    assert.equal(status.enabled, false);

    const createResponse = await request("/api/owner/backups", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: { reason: "test" }
    });
    assert.equal(createResponse.status, 201);
    const data = await createResponse.json();
    assert.match(data.backup.fileName, /^studentcart-backup-/);
  });

  it("returns customer recommendations", async () => {
    const session = await login("customer@studentcart.test", "Customer@123");
    const response = await request("/api/recommendations", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(Array.isArray(data.products));
  });

  it("filters products by category", async () => {
    const response = await request("/api/products?category=Electronics");
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(data.products.length > 0);
    assert.ok(data.products.every((product) => product.category === "Electronics"));
    assert.ok(data.categoryDetails.some((category) => category.name === "Electronics"));
  });

  it("lets owners create and remove products", async () => {
    const session = await login(ownerEmail, ownerPassword);
    const uploadResponse = await request("/api/owner/uploads/images", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: {
        images: [
          {
            name: "qa-pixel.png",
            type: "image/png",
            dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII="
          }
        ]
      }
    });
    assert.equal(uploadResponse.status, 201);
    const uploadData = await uploadResponse.json();
    assert.equal(uploadData.urls.length, 1);

    const uploadedImage = await fetch(uploadData.urls[0]);
    assert.equal(uploadedImage.status, 200);

    const createResponse = await request("/api/owner/products", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: {
        name: "Temporary Test Product",
        description: "Product created by smoke test and removed immediately.",
        price: 199,
        discount: 5,
        category: "General",
        subcategory: "Testing",
        brand: "StudentCart QA",
        stock: 3,
        images: uploadData.urls
      }
    });
    assert.equal(createResponse.status, 201);
    const createData = await createResponse.json();
    const deleteResponse = await request(`/api/owner/products/${createData.product.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(deleteResponse.status, 204);
  });

  it("returns owner payment operations data", async () => {
    const session = await login(ownerEmail, ownerPassword);
    const response = await request("/api/owner/payments", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(Array.isArray(data.payments));
    assert.ok(Number.isFinite(data.summary.collected));
  });

  it("exposes only QR payment options and rejects non-QR checkout", async () => {
    const session = await login("customer@studentcart.test", "Customer@123");
    const productsResponse = await request("/api/products");
    const { products } = await productsResponse.json();
    const cartResponse = await request("/api/cart/items", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: { productId: products[0].id, quantity: 1 }
    });
    assert.equal(cartResponse.status, 201);

    const paymentOptions = await request("/api/payments/options");
    assert.equal(paymentOptions.status, 200);
    const paymentOptionData = await paymentOptions.json();
    assert.equal(paymentOptionData.upi.enabled, true);
    assert.equal(Object.hasOwn(paymentOptionData, "upi"), true);
    assert.equal(Object.hasOwn(paymentOptionData, "card"), false);

    const nonQrOrder = await request("/api/orders", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: {
        paymentMethod: "card",
        manualReference: "UPIADV123456"
      }
    });
    assert.equal(nonQrOrder.status, 400);
    const nonQrData = await nonQrOrder.json();
    assert.match(nonQrData.message, /Only QR \/ UPI payment is available/);

    const missingReference = await request("/api/orders", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: {
        paymentMethod: "upi_qr",
        address: {
          label: "Home",
          line1: "QA Street",
          city: "Bengaluru",
          state: "Karnataka",
          pincode: "560001"
        }
      }
    });
    assert.equal(missingReference.status, 400);
  });

  it("supports QR advance, owner verification, and post-delivery balance payment", async () => {
    const signup = await request("/api/auth/signup/customer", {
      method: "POST",
      body: {
        name: "QR Customer",
        email: `qr-${Date.now()}@studentcart.test`,
        password: "Customer@123",
        phone: "9876543210"
      }
    });
    assert.equal(signup.status, 201);
    const customer = await signup.json();

    const productsResponse = await request("/api/products");
    const { products } = await productsResponse.json();
    const cartResponse = await request("/api/cart/items", {
      method: "POST",
      headers: { Authorization: `Bearer ${customer.accessToken}` },
      body: { productId: products[1].id, quantity: 1 }
    });
    assert.equal(cartResponse.status, 201);

    const orderResponse = await request("/api/orders", {
      method: "POST",
      headers: { Authorization: `Bearer ${customer.accessToken}` },
      body: {
        paymentMethod: "upi_qr",
        manualReference: "UPIADV123456",
        customer: {
          name: "QR Customer",
          phone: "9876543210"
        },
        address: {
          label: "Home",
          line1: "QR Street",
          city: "Bengaluru",
          state: "Karnataka",
          pincode: "560001"
        }
      }
    });
    assert.equal(orderResponse.status, 201);
    const orderData = await orderResponse.json();
    assert.equal(orderData.order.status, "payment_review");
    assert.equal(orderData.order.payment.advanceStatus, "pending_verification");

    const owner = await login(ownerEmail, ownerPassword);
    const paymentsBefore = await request("/api/owner/payments", {
      headers: { Authorization: `Bearer ${owner.accessToken}` }
    });
    const paymentsBeforeData = await paymentsBefore.json();
    const advancePayment = paymentsBeforeData.payments.find((payment) => payment.orderId === orderData.order.id && payment.stage === "advance");
    assert.equal(advancePayment.status, "pending");

    const verifyAdvance = await request(`/api/owner/payments/${advancePayment.id}/status`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${owner.accessToken}` },
      body: { status: "paid" }
    });
    assert.equal(verifyAdvance.status, 200);
    const verifiedAdvanceData = await verifyAdvance.json();
    assert.equal(verifiedAdvanceData.order.status, "paid");
    assert.equal(verifiedAdvanceData.order.payment.advanceStatus, "paid");
    assert.ok(verifiedAdvanceData.order.payment.dueAmount > 0);

    const delivered = await request(`/api/owner/orders/${orderData.order.id}/status`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${owner.accessToken}` },
      body: { status: "delivered" }
    });
    assert.equal(delivered.status, 200);
    const deliveredData = await delivered.json();
    assert.equal(deliveredData.order.payment.status, "balance_due");

    const balanceSubmit = await request(`/api/orders/${orderData.order.id}/pay-balance`, {
      method: "POST",
      headers: { Authorization: `Bearer ${customer.accessToken}` },
      body: {
        paymentMethod: "upi_qr",
        manualReference: "UPIBAL123456"
      }
    });
    assert.equal(balanceSubmit.status, 200);
    const balanceData = await balanceSubmit.json();
    assert.equal(balanceData.order.payment.balanceStatus, "pending_verification");

    const paymentsAfter = await request("/api/owner/payments", {
      headers: { Authorization: `Bearer ${owner.accessToken}` }
    });
    const paymentsAfterData = await paymentsAfter.json();
    const balancePayment = paymentsAfterData.payments.find((payment) => payment.orderId === orderData.order.id && payment.stage === "balance");
    assert.equal(balancePayment.status, "pending");

    const verifyBalance = await request(`/api/owner/payments/${balancePayment.id}/status`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${owner.accessToken}` },
      body: { status: "paid" }
    });
    assert.equal(verifyBalance.status, 200);
    const verifyBalanceData = await verifyBalance.json();
    assert.equal(verifyBalanceData.order.payment.status, "paid");
    assert.equal(verifyBalanceData.order.payment.dueAmount, 0);
  });

  it("lets guests place QR orders and exposes contact details to owners", async () => {
    const productsResponse = await request("/api/products");
    const { products } = await productsResponse.json();
    const guestOrderResponse = await request("/api/guest/orders", {
      method: "POST",
      body: {
        items: [{ productId: products[2].id, quantity: 1 }],
        paymentMethod: "upi_qr",
        manualReference: "GUESTUPI123456",
        customer: {
          name: "Guest Buyer",
          phone: "9123456789"
        },
        address: {
          label: "Office",
          line1: "Guest Street",
          city: "Bengaluru",
          state: "Karnataka",
          pincode: "560002"
        }
      }
    });
    assert.equal(guestOrderResponse.status, 201);
    const guestOrderData = await guestOrderResponse.json();
    assert.equal(guestOrderData.order.customer.guest, true);
    assert.equal(guestOrderData.order.customer.phone, "9123456789");

    const lookupResponse = await request("/api/guest/orders/lookup", {
      method: "POST",
      body: {
        orderId: guestOrderData.order.id,
        phone: "9123456789"
      }
    });
    assert.equal(lookupResponse.status, 200);

    const owner = await login(ownerEmail, ownerPassword);
    const ordersResponse = await request("/api/owner/orders", {
      headers: { Authorization: `Bearer ${owner.accessToken}` }
    });
    const ordersData = await ordersResponse.json();
    const ownerOrder = ordersData.orders.find((order) => order.id === guestOrderData.order.id);
    assert.equal(ownerOrder.customer.name, "Guest Buyer");
    assert.equal(ownerOrder.customer.phone, "9123456789");
    assert.equal(ownerOrder.address.line1, "Guest Street");

    const paymentsResponse = await request("/api/owner/payments", {
      headers: { Authorization: `Bearer ${owner.accessToken}` }
    });
    const paymentsData = await paymentsResponse.json();
    const payment = paymentsData.payments.find((item) => item.orderId === guestOrderData.order.id);
    assert.equal(payment.customerName, "Guest Buyer");
    assert.equal(payment.customerPhone, "9123456789");
  });

  it("lets owners toggle and delete coupons", async () => {
    const session = await login(ownerEmail, ownerPassword);
    const code = `QA${Date.now()}`;
    const createResponse = await request("/api/owner/coupons", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: {
        code,
        label: "QA coupon",
        discountType: "fixed",
        value: 10,
        minOrder: 100,
        maxDiscount: 10
      }
    });
    assert.equal(createResponse.status, 201);
    const toggleResponse = await request(`/api/owner/coupons/${code}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${session.accessToken}` },
      body: { active: false }
    });
    assert.equal(toggleResponse.status, 200);
    const toggleData = await toggleResponse.json();
    assert.equal(toggleData.coupon.active, false);
    const deleteResponse = await request(`/api/owner/coupons/${code}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(deleteResponse.status, 204);
  });

  it("downloads invoices as PDFs", async () => {
    const session = await login(ownerEmail, ownerPassword);
    const ordersResponse = await request("/api/owner/orders", {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    const ordersData = await ordersResponse.json();
    const orderId = ordersData.orders[0].id;
    const response = await request(`/api/orders/${orderId}/invoice`, {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /application\/pdf/);
  });
});
