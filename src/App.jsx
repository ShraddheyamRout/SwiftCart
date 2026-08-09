import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  AlertTriangle,
  Activity,
  BarChart3,
  Bell,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  FileText,
  Heart,
  HelpCircle,
  Home,
  ImagePlus,
  IndianRupee,
  LifeBuoy,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Megaphone,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  PackagePlus,
  Percent,
  Plus,
  QrCode,
  ReceiptText,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Tag,
  Trash2,
  Truck,
  User,
  UserPlus,
  Users,
  WalletCards,
  X
} from "lucide-react";
import {
  apiFetch,
  formatDate,
  formatMoney,
  getStoredAuth,
  setStoredAuth,
  statusLabel
} from "./lib/api.js";

const chartColors = ["#0f9d58", "#1d4ed8", "#f59e0b", "#dc2626", "#7c3aed", "#0891b2"];
const defaultImage = "https://images.unsplash.com/photo-1586880244386-8b3e34c8382c?auto=format&fit=crop&w=900&q=80";
const heroImage = "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1600&q=85";
const categoryVisuals = {
  Electronics: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=500&q=80",
  Fashion: "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=500&q=80",
  Beauty: "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=500&q=80",
  Home: "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=500&q=80",
  Sports: "https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=500&q=80",
  Books: "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=500&q=80",
  Toys: "https://images.unsplash.com/photo-1558060370-d644479cb6f7?auto=format&fit=crop&w=500&q=80",
  Pharmacy: "https://images.unsplash.com/photo-1587854692152-cbe660dbde88?auto=format&fit=crop&w=500&q=80",
  General: "https://images.unsplash.com/photo-1586880244386-8b3e34c8382c?auto=format&fit=crop&w=500&q=80",
  All: "https://images.unsplash.com/photo-1607083206968-13611e3d76db?auto=format&fit=crop&w=500&q=80"
};
const promiseCards = [
  { label: "8-18 min", helper: "local delivery", icon: Truck },
  { label: "QR / UPI", helper: "manual verification", icon: QrCode },
  { label: "Invoices", helper: "downloadable PDF", icon: ReceiptText },
  { label: "Protected", helper: "JWT and RBAC", icon: ShieldCheck }
];
const defaultFilters = {
  search: "",
  category: "All",
  subcategory: "",
  brand: "",
  minPrice: "",
  maxPrice: "",
  rating: "",
  discount: "",
  sort: "relevance"
};
const ownerCategoryOptions = ["Electronics", "Fashion", "Beauty", "Home", "Sports", "Books", "Toys", "Pharmacy", "General"];
const paymentQrImage = "/bharatpe-payment-qr.jpeg";
const guestCartKey = "studentcart-guest-cart";
const guestWishlistKey = "studentcart-guest-wishlist";
const guestOrdersKey = "studentcart-guest-orders";
const guestRecentKey = "studentcart-guest-recent";
const publicGuestUser = {
  id: "guest",
  name: "Guest customer",
  email: "",
  phone: "",
  role: "guest",
  addresses: []
};

const emptyProductForm = {
  name: "",
  description: "",
  price: "",
  discount: "",
  category: "Electronics",
  subcategory: "",
  brand: "",
  stock: "",
  reservedStock: "0",
  warehouse: "",
  supplier: "",
  expiry: "",
  sku: "",
  barcode: "",
  weight: "",
  dimensions: "",
  images: "",
  tags: ""
};

function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

function AppButton({ children, variant = "primary", icon: Icon, className, ...props }) {
  return (
    <button className={cx("btn", `btn-${variant}`, className)} {...props}>
      {Icon ? <Icon size={16} aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}

function IconButton({ label, icon: Icon, className, ...props }) {
  return (
    <button className={cx("icon-btn", className)} aria-label={label} title={label} {...props}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function readStoredJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStoredJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function emptyGuestCart() {
  return { items: [], couponCode: null, updatedAt: new Date().toISOString() };
}

function splitClientPayment(total) {
  const advanceAmount = Math.ceil(Number(total || 0) * 0.5);
  return {
    advanceAmount,
    balanceAmount: Math.max(0, Number(total || 0) - advanceAmount)
  };
}

function clientCartSummary(products, coupons, cartState) {
  const sourceItems = Array.isArray(cartState?.items) ? cartState.items : [];
  const items = sourceItems
    .map((item) => {
      const product = products.find((entry) => entry.id === item.productId);
      if (!product) return null;
      const quantity = Math.max(1, Math.min(Number(product.availableStock || 0), Math.floor(Number(item.quantity || 1))));
      if (!quantity) return null;
      return {
        productId: product.id,
        name: product.name,
        image: product.images?.[0],
        category: product.category,
        brand: product.brand,
        quantity,
        maxQuantity: Number(product.availableStock || 0),
        unitPrice: Number(product.finalPrice || product.price || 0),
        mrpUnitPrice: Number(product.price || 0),
        discount: Number(product.discount || 0),
        lineTotal: Number(product.finalPrice || product.price || 0) * quantity
      };
    })
    .filter(Boolean);

  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const coupon = coupons.find((item) =>
    item.active !== false &&
    item.code?.toUpperCase() === String(cartState?.couponCode || "").toUpperCase() &&
    subtotal >= Number(item.minOrder || 0) &&
    new Date(item.expiresAt).getTime() >= Date.now()
  );
  const rawDiscount = coupon
    ? coupon.discountType === "percentage"
      ? Math.round(subtotal * (Number(coupon.value || 0) / 100))
      : Number(coupon.value || 0)
    : 0;
  const discountTotal = Math.min(rawDiscount, Number(coupon?.maxDiscount || rawDiscount || 0));
  const taxable = Math.max(0, subtotal - discountTotal);
  const tax = Math.round(taxable * 0.05);
  const deliveryFee = taxable > 999 || taxable === 0 ? 0 : 39;
  const total = taxable + tax + deliveryFee;
  const split = splitClientPayment(total);

  return {
    items,
    couponCode: coupon?.code || null,
    coupon: coupon || null,
    subtotal,
    discountTotal,
    tax,
    deliveryFee,
    total,
    advancePercent: 50,
    advanceAmount: split.advanceAmount,
    balanceAmount: split.balanceAmount,
    updatedAt: cartState?.updatedAt || new Date().toISOString()
  };
}

function Stat({ label, value, helper, icon: Icon, tone = "green" }) {
  return (
    <article className={cx("stat-card", `tone-${tone}`)}>
      <div className="stat-icon">{Icon ? <Icon size={20} aria-hidden="true" /> : null}</div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        {helper ? <small>{helper}</small> : null}
      </div>
    </article>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Toast({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="toast">
      <span>{message}</span>
      <IconButton label="Close" icon={X} onClick={onClose} />
    </div>
  );
}

function AuthPage({ onAuth, notify, onGuest, initialMode = "login" }) {
  const [mode, setMode] = useState(initialMode);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    phone: ""
  });

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    try {
      const path = mode === "login" ? "/auth/login" : "/auth/signup/customer";
      const payload = mode === "login"
        ? { email: form.email, password: form.password }
        : form;
      const data = await apiFetch(path, { method: "POST", body: payload });
      onAuth(data);
      notify(`Signed in as ${data.user.role}`);
    } catch (error) {
      notify(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-panel">
        <div className="brand-mark">
          <span><Store size={28} /></span>
          <div>
            <strong>StudentCart</strong>
            <small>General marketplace</small>
          </div>
        </div>

        <div className="auth-copy">
          <h1>Fast commerce for every item</h1>
          <p>Secure owner and customer access with product management, QR payment verification, orders, inventory, refunds, invoices, and analytics.</p>
        </div>

        <div className="auth-metrics">
          <Stat label="Catalog ready" value="Multi-category" helper="products, coupons, inventory" icon={Package} />
          <Stat label="Revenue insights" value="Live charts" helper="orders, trends, exports" icon={BarChart3} tone="blue" />
        </div>
      </section>

      <section className="auth-card">
        <div className="segmented">
          <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Login</button>
          <button className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")}>Signup</button>
        </div>

        <form onSubmit={submit} className="form-stack">
          {mode === "signup" ? (
            <Field label="Name">
              <input value={form.name} onChange={(event) => update("name", event.target.value)} required />
            </Field>
          ) : null}
          <Field label="Email">
            <input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} required />
          </Field>
          <Field label="Password">
            <input type="password" value={form.password} onChange={(event) => update("password", event.target.value)} minLength={8} required />
          </Field>
          {mode === "signup" ? (
            <Field label="Phone">
              <input value={form.phone} onChange={(event) => update("phone", event.target.value)} />
            </Field>
          ) : null}
          <AppButton type="submit" icon={mode === "login" ? LockKeyhole : UserPlus} disabled={loading}>
            {loading ? "Please wait" : mode === "login" ? "Sign in" : "Create customer account"}
          </AppButton>
        </form>
        {onGuest ? (
          <button className="guest-continue" type="button" onClick={onGuest}>
            Continue shopping without signup
          </button>
        ) : null}
      </section>
    </main>
  );
}

function App() {
  const [auth, setAuth] = useState(getStoredAuth());
  const [toast, setToast] = useState("");
  const [authScreenOpen, setAuthScreenOpen] = useState(false);
  const [authMode, setAuthMode] = useState("login");

  function notify(message) {
    setToast(message);
    window.clearTimeout(window.studentCartToast);
    window.studentCartToast = window.setTimeout(() => setToast(""), 3800);
  }

  function handleAuth(session) {
    setStoredAuth(session);
    setAuth(session);
    setAuthScreenOpen(false);
  }

  async function logout() {
    const session = getStoredAuth();
    try {
      if (session?.refreshToken) {
        await apiFetch("/auth/logout", {
          method: "POST",
          body: { refreshToken: session.refreshToken }
        });
      }
    } catch {
      // Local signout should still complete if the token has already expired.
    } finally {
      setStoredAuth(null);
      setAuth(null);
      notify("Signed out");
    }
  }

  function openAuth(mode = "login") {
    setAuthMode(mode);
    setAuthScreenOpen(true);
  }

  if (!auth?.user) {
    if (authScreenOpen) {
      return (
        <>
          <AuthPage onAuth={handleAuth} notify={notify} onGuest={() => setAuthScreenOpen(false)} initialMode={authMode} />
          <Toast message={toast} onClose={() => setToast("")} />
        </>
      );
    }

    return (
      <>
        <CustomerPortal
          auth={null}
          onLogout={logout}
          onLoginClick={openAuth}
          notify={notify}
        />
        <Toast message={toast} onClose={() => setToast("")} />
      </>
    );
  }

  return (
    <>
      {auth.user.role === "owner" ? (
        <OwnerPortal auth={auth} onLogout={logout} notify={notify} />
      ) : (
        <CustomerPortal auth={auth} onLogout={logout} onLoginClick={openAuth} notify={notify} />
      )}
      <Toast message={toast} onClose={() => setToast("")} />
    </>
  );
}

function CustomerPortal({ auth, onLogout, onLoginClick, notify }) {
  const [view, setView] = useState("shop");
  const [products, setProducts] = useState([]);
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [categories, setCategories] = useState(["All"]);
  const [categoryDetails, setCategoryDetails] = useState([]);
  const [resultTotal, setResultTotal] = useState(0);
  const [cart, setCart] = useState(null);
  const [wishlist, setWishlist] = useState([]);
  const [orders, setOrders] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [paymentOptions, setPaymentOptions] = useState({
    advancePercent: 50,
    upi: { enabled: true, payeeName: "BharatPe UPI", qrImageUrl: paymentQrImage }
  });
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(defaultFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [guestCart, setGuestCart] = useState(() => readStoredJson(guestCartKey, emptyGuestCart()));
  const [guestOrders, setGuestOrders] = useState(() => readStoredJson(guestOrdersKey, []));
  const [guestWishlist, setGuestWishlist] = useState(() => readStoredJson(guestWishlistKey, []));
  const [guestRecentIds, setGuestRecentIds] = useState(() => readStoredJson(guestRecentKey, []));

  const isGuest = !auth?.user;
  const customerUser = auth?.user || publicGuestUser;
  const cartCount = cart?.items?.reduce((sum, item) => sum + item.quantity, 0) || 0;
  const wishlistSet = useMemo(() => new Set(wishlist), [wishlist]);
  const hasActiveFilters = Boolean(
    filters.search ||
    filters.category !== "All" ||
    filters.subcategory ||
    filters.brand ||
    filters.minPrice ||
    filters.maxPrice ||
    filters.rating ||
    filters.discount
  );
  const selectedCategory = categoryDetails.find((item) => item.name === filters.category);
  const subcategoryOptions = filters.category === "All"
    ? Array.from(new Set(categoryDetails.flatMap((item) => item.subcategories || []))).sort()
    : selectedCategory?.subcategories || [];
  const brandOptions = filters.category === "All"
    ? Array.from(new Set(categoryDetails.flatMap((item) => item.brands || []))).sort()
    : selectedCategory?.brands || [];

  useEffect(() => {
    loadProducts();
  }, [filters.search, filters.category, filters.subcategory, filters.brand, filters.minPrice, filters.maxPrice, filters.rating, filters.discount, filters.sort]);

  useEffect(() => {
    loadCustomerData();
  }, []);

  useEffect(() => {
    if (!isGuest) return;
    writeStoredJson(guestCartKey, guestCart);
    writeStoredJson(guestWishlistKey, guestWishlist);
    writeStoredJson(guestOrdersKey, guestOrders);
    writeStoredJson(guestRecentKey, guestRecentIds);
    setCart(clientCartSummary(catalogProducts, coupons, guestCart));
    setWishlist(guestWishlist);
    setOrders(guestOrders);
    setRecommendations([...catalogProducts]
      .sort((a, b) => Number(b.sold || 0) - Number(a.sold || 0) || Number(b.rating || 0) - Number(a.rating || 0))
      .slice(0, 8));
    setRecentlyViewed(guestRecentIds
      .map((productId) => catalogProducts.find((product) => product.id === productId))
      .filter(Boolean));
  }, [isGuest, guestCart, guestWishlist, guestOrders, guestRecentIds, catalogProducts, coupons]);

  async function loadProducts() {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    try {
      const data = await apiFetch(`/products?${params.toString()}`);
      setProducts(data.products);
      setCatalogProducts((current) => {
        const rows = new Map(current.map((product) => [product.id, product]));
        data.products.forEach((product) => rows.set(product.id, product));
        return Array.from(rows.values());
      });
      setCategories(data.categories);
      setCategoryDetails(data.categoryDetails || []);
      setResultTotal(data.total ?? data.products.length);
    } catch (error) {
      notify(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadCustomerData() {
    try {
      if (isGuest) {
        const [productData, couponData, paymentOptionData] = await Promise.all([
          apiFetch("/products"),
          apiFetch("/coupons"),
          apiFetch("/payments/options")
        ]);
        setCatalogProducts(productData.products);
        setCoupons(couponData.coupons);
        setPaymentOptions(paymentOptionData);
        setWishlist(guestWishlist);
        setOrders(guestOrders);
        setCart(clientCartSummary(productData.products, couponData.coupons, guestCart));
        setRecommendations(productData.products.slice(0, 8));
        setRecentlyViewed(guestRecentIds
          .map((productId) => productData.products.find((product) => product.id === productId))
          .filter(Boolean));
        setNotifications([]);
        setSupportTickets([]);
        return;
      }

      const [cartData, wishlistData, orderData, couponData, notificationData, paymentOptionData] = await Promise.all([
        apiFetch("/cart"),
        apiFetch("/wishlist"),
        apiFetch("/orders"),
        apiFetch("/coupons"),
        apiFetch("/notifications"),
        apiFetch("/payments/options")
      ]);
      const [recommendationData, recentData, supportData] = await Promise.all([
        apiFetch("/recommendations"),
        apiFetch("/recently-viewed"),
        apiFetch("/support/tickets")
      ]);
      setCart(cartData.cart);
      setWishlist(wishlistData.productIds);
      setOrders(orderData.orders);
      setCoupons(couponData.coupons);
      setNotifications(notificationData.notifications);
      setPaymentOptions(paymentOptionData);
      setRecommendations(recommendationData.products);
      setRecentlyViewed(recentData.products);
      setSupportTickets(supportData.tickets);
    } catch (error) {
      notify(error.message);
    }
  }

  function updateFilter(key, value) {
    setLoading(true);
    setFilters((current) => {
      const next = { ...current, [key]: value };
      if (key === "category") {
        next.subcategory = "";
        next.brand = "";
      }
      return next;
    });
  }

  function clearFilters() {
    setLoading(true);
    setFilters(defaultFilters);
  }

  async function openProduct(product) {
    setSelectedProduct(product);
    if (isGuest) {
      setGuestRecentIds((current) => [product.id, ...current.filter((productId) => productId !== product.id)].slice(0, 12));
      return;
    }
    try {
      await apiFetch(`/recently-viewed/${product.id}`, { method: "POST" });
      const data = await apiFetch("/recently-viewed");
      setRecentlyViewed(data.products);
    } catch {
      // Recently viewed should never block product browsing.
    }
  }

  async function addToCart(productId) {
    if (isGuest) {
      const product = catalogProducts.find((item) => item.id === productId) || products.find((item) => item.id === productId);
      if (!product || Number(product.availableStock || 0) < 1) {
        notify("Item is out of stock");
        return;
      }
      setGuestCart((current) => {
        const existing = current.items.find((item) => item.productId === productId);
        const nextQuantity = Math.min(Number(product.availableStock || 0), Number(existing?.quantity || 0) + 1);
        const items = existing
          ? current.items.map((item) => item.productId === productId ? { ...item, quantity: nextQuantity } : item)
          : [...current.items, { productId, quantity: 1 }];
        return { ...current, items, updatedAt: new Date().toISOString() };
      });
      notify("Added to cart");
      return;
    }

    try {
      const data = await apiFetch("/cart/items", {
        method: "POST",
        body: { productId, quantity: 1 }
      });
      setCart(data.cart);
      notify("Added to cart");
    } catch (error) {
      notify(error.message);
    }
  }

  async function toggleWishlist(productId) {
    if (isGuest) {
      setGuestWishlist((current) => current.includes(productId)
        ? current.filter((item) => item !== productId)
        : [...current, productId]);
      return;
    }

    try {
      const data = await apiFetch(`/wishlist/${productId}`, { method: "POST" });
      setWishlist(data.productIds);
    } catch (error) {
      notify(error.message);
    }
  }

  async function updateQuantity(productId, quantity) {
    if (isGuest) {
      const product = catalogProducts.find((item) => item.id === productId) || products.find((item) => item.id === productId);
      const maxQuantity = Number(product?.availableStock || 0);
      setGuestCart((current) => ({
        ...current,
        items: Number(quantity) <= 0 || maxQuantity <= 0
          ? current.items.filter((item) => item.productId !== productId)
          : current.items.map((item) => item.productId === productId
            ? { ...item, quantity: Math.min(maxQuantity, Math.max(1, Number(quantity))) }
            : item),
        updatedAt: new Date().toISOString()
      }));
      return;
    }

    try {
      const data = await apiFetch(`/cart/items/${productId}`, {
        method: "PATCH",
        body: { quantity }
      });
      setCart(data.cart);
    } catch (error) {
      notify(error.message);
    }
  }

  async function removeItem(productId) {
    if (isGuest) {
      setGuestCart((current) => ({
        ...current,
        items: current.items.filter((item) => item.productId !== productId),
        updatedAt: new Date().toISOString()
      }));
      return;
    }

    try {
      const data = await apiFetch(`/cart/items/${productId}`, { method: "DELETE" });
      setCart(data.cart);
    } catch (error) {
      notify(error.message);
    }
  }

  async function applyCoupon(code) {
    if (isGuest) {
      const normalized = String(code || "").toUpperCase().trim();
      const preview = clientCartSummary(catalogProducts, coupons, { ...guestCart, couponCode: normalized });
      if (!preview.coupon) {
        notify("Coupon is invalid, expired, or below minimum order value");
        return;
      }
      setGuestCart((current) => ({ ...current, couponCode: preview.coupon.code, updatedAt: new Date().toISOString() }));
      notify("Coupon applied");
      return;
    }

    try {
      const data = await apiFetch("/cart/apply-coupon", { method: "POST", body: { code } });
      setCart(data.cart);
      notify("Coupon applied");
    } catch (error) {
      notify(error.message);
    }
  }

  async function placeOrder(address, paymentRequest = { method: "upi_qr", reference: "" }) {
    try {
      if (isGuest) {
        const data = await apiFetch("/guest/orders", {
          method: "POST",
          body: {
            items: guestCart.items,
            couponCode: guestCart.couponCode,
            paymentMethod: "upi_qr",
            manualReference: paymentRequest.reference,
            customer: paymentRequest.customer,
            address
          }
        });
        setGuestCart(emptyGuestCart());
        setGuestOrders((current) => [data.order, ...current]);
        setView("orders");
        notify("Order placed. Owner will verify your 50% advance UPI payment.");
        loadProducts();
        return;
      }

      const data = await apiFetch("/orders", {
        method: "POST",
        body: {
          paymentMethod: "upi_qr",
          manualReference: paymentRequest.reference,
          customer: paymentRequest.customer,
          address
        }
      });
      setCart(data.cart);
      setOrders((current) => [data.order, ...current]);
      setView("orders");
      notify("Order placed. Owner will verify your 50% advance UPI payment.");
      loadProducts();
    } catch (error) {
      notify(error.message);
    }
  }

  async function payBalance(orderId, paymentRequest = { method: "upi_qr", reference: "" }) {
    if (isGuest) {
      notify("For guest orders, the owner will confirm remaining payment using your phone number.");
      return;
    }

    try {
      const data = await apiFetch(`/orders/${orderId}/pay-balance`, {
        method: "POST",
        body: {
          paymentMethod: "upi_qr",
          manualReference: paymentRequest.reference
        }
      });
      setOrders((current) => current.map((order) => order.id === orderId ? data.order : order));
      notify("Balance reference submitted for owner verification");
    } catch (error) {
      notify(error.message);
    }
  }

  async function cancelOrder(orderId) {
    if (isGuest) {
      notify("For guest orders, contact the owner with your order ID to cancel.");
      return;
    }

    try {
      const data = await apiFetch(`/orders/${orderId}/cancel`, {
        method: "PATCH",
        body: { reason: "Customer cancellation" }
      });
      setOrders((current) => current.map((order) => order.id === orderId ? data.order : order));
      notify("Order cancelled");
    } catch (error) {
      notify(error.message);
    }
  }

  async function requestRefund(orderId) {
    if (isGuest) {
      notify("For guest orders, contact the owner with your order ID to request a refund.");
      return;
    }

    try {
      const data = await apiFetch(`/orders/${orderId}/refund`, {
        method: "POST",
        body: { reason: "Customer requested refund" }
      });
      setOrders((current) => current.map((order) => order.id === orderId ? data.order : order));
      notify("Refund request sent");
    } catch (error) {
      notify(error.message);
    }
  }

  async function submitReview(productId, rating, comment) {
    if (isGuest) {
      notify("Sign in before reviewing delivered products.");
      return;
    }

    try {
      await apiFetch(`/products/${productId}/reviews`, {
        method: "POST",
        body: { rating, comment }
      });
      notify("Review saved");
      loadProducts();
    } catch (error) {
      notify(error.message);
    }
  }

  async function createSupportTicket(ticket) {
    if (isGuest) {
      notify("Sign in to create support tickets, or contact the owner with your order ID.");
      return;
    }

    try {
      const data = await apiFetch("/support/tickets", {
        method: "POST",
        body: ticket
      });
      setSupportTickets((current) => [data.ticket, ...current]);
      notify("Support ticket created");
    } catch (error) {
      notify(error.message);
    }
  }

  async function downloadInvoice(orderId) {
    if (isGuest) {
      notify("For guest orders, ask the owner to download the invoice from the owner dashboard.");
      return;
    }

    try {
      const blob = await apiFetch(`/orders/${orderId}/invoice`, { responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${orderId}-invoice.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      notify(error.message);
    }
  }

  async function refreshGuestOrders() {
    if (!isGuest || !guestOrders.length) return;
    try {
      const refreshed = await Promise.all(guestOrders.map(async (order) => {
        try {
          const data = await apiFetch("/guest/orders/lookup", {
            method: "POST",
            body: {
              orderId: order.id,
              phone: order.customer?.phone
            }
          });
          return data.order;
        } catch {
          return order;
        }
      }));
      setGuestOrders(refreshed);
      notify("Order status refreshed");
    } catch (error) {
      notify(error.message);
    }
  }

  return (
    <div className="app-shell">
      <CustomerHeader
        user={customerUser}
        isGuest={isGuest}
        view={view}
        setView={setView}
        filters={filters}
        updateFilter={updateFilter}
        cartCount={cartCount}
        notificationCount={notifications.filter((item) => !item.read).length}
        onLogout={onLogout}
        onLoginClick={onLoginClick}
      />

      {view === "shop" ? (
        <main className="customer-layout">
          <button className="mobile-filter-toggle" type="button" onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal size={18} />
            <span>Filters</span>
            <b>{resultTotal}</b>
          </button>

          <aside className={cx("filter-panel", filtersOpen && "open")}>
            <div className="panel-title">
              <SlidersHorizontal size={18} />
              <strong>Filters</strong>
              <IconButton className="filter-close" label="Close filters" icon={X} onClick={() => setFiltersOpen(false)} />
            </div>
            <div className="filter-summary">
              <strong>{resultTotal}</strong>
              <span>{resultTotal === 1 ? "matching item" : "matching items"}</span>
            </div>
            <Field label="Category">
              <select value={filters.category} onChange={(event) => updateFilter("category", event.target.value)}>
                {categories.map((category) => <option key={category}>{category}</option>)}
              </select>
            </Field>
            <Field label="Subcategory">
              <select value={filters.subcategory} onChange={(event) => updateFilter("subcategory", event.target.value)}>
                <option value="">All subcategories</option>
                {subcategoryOptions.map((subcategory) => <option key={subcategory} value={subcategory}>{subcategory}</option>)}
              </select>
            </Field>
            <Field label="Brand">
              <select value={filters.brand} onChange={(event) => updateFilter("brand", event.target.value)}>
                <option value="">All brands</option>
                {brandOptions.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
              </select>
            </Field>
            <Field label="Minimum price">
              <input type="number" value={filters.minPrice} onChange={(event) => updateFilter("minPrice", event.target.value)} />
            </Field>
            <Field label="Maximum price">
              <input type="number" value={filters.maxPrice} onChange={(event) => updateFilter("maxPrice", event.target.value)} />
            </Field>
            <Field label="Rating">
              <select value={filters.rating} onChange={(event) => updateFilter("rating", event.target.value)}>
                <option value="">Any rating</option>
                <option value="4">4 stars and above</option>
                <option value="4.5">4.5 stars and above</option>
              </select>
            </Field>
            <Field label="Discount">
              <select value={filters.discount} onChange={(event) => updateFilter("discount", event.target.value)}>
                <option value="">Any discount</option>
                <option value="10">10% and above</option>
                <option value="20">20% and above</option>
                <option value="30">30% and above</option>
              </select>
            </Field>
            <ActiveFilterChips filters={filters} onClear={clearFilters} />
          </aside>

          <section className="shop-surface">
            <ShopHero
              user={customerUser}
              products={products}
              categories={categories}
              categoryDetails={categoryDetails}
              filters={filters}
              updateFilter={updateFilter}
              onAdd={addToCart}
              onOpen={openProduct}
            />

            <div className="surface-toolbar">
              <div>
                <span className="eyebrow">Marketplace</span>
                <h2>{filters.category === "All" ? "All products" : filters.category}</h2>
                <p className="result-copy">{hasActiveFilters ? `${resultTotal} filtered results` : `${resultTotal} items available`}</p>
              </div>
              <select value={filters.sort} onChange={(event) => updateFilter("sort", event.target.value)}>
                <option value="relevance">Relevance</option>
                <option value="best-selling">Best selling</option>
                <option value="newest">Newest</option>
                <option value="rating">Highest rated</option>
                <option value="discount">Biggest discount</option>
                <option value="price-asc">Price low to high</option>
                <option value="price-desc">Price high to low</option>
              </select>
            </div>

            {loading ? <div className="empty-state">Loading products</div> : null}
            {!loading && products.length === 0 ? <div className="empty-state">No matching products</div> : null}
            <div className="product-grid">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  liked={wishlistSet.has(product.id)}
                  onAdd={() => addToCart(product.id)}
                  onWish={() => toggleWishlist(product.id)}
                  onOpen={() => openProduct(product)}
                />
              ))}
            </div>

            <ProductShelf
              title="Recommended for you"
              eyebrow="Personalized"
              products={hasActiveFilters ? [] : recommendations}
              wishlistSet={wishlistSet}
              onAdd={addToCart}
              onWish={toggleWishlist}
              onOpen={openProduct}
            />
            <ProductShelf
              title="Recently viewed"
              eyebrow="Continue browsing"
              products={hasActiveFilters ? [] : recentlyViewed}
              wishlistSet={wishlistSet}
              onAdd={addToCart}
              onWish={toggleWishlist}
              onOpen={openProduct}
            />
          </section>
        </main>
      ) : null}

      {view === "cart" ? (
        <CartView
          cart={cart}
          coupons={coupons}
          user={customerUser}
          isGuest={isGuest}
          paymentOptions={paymentOptions}
          onQuantity={updateQuantity}
          onRemove={removeItem}
          onApplyCoupon={applyCoupon}
          onPlaceOrder={placeOrder}
        />
      ) : null}

      {view === "orders" ? (
        <OrdersView
          orders={orders}
          onCancel={cancelOrder}
          onRefund={requestRefund}
          onInvoice={downloadInvoice}
          onReview={submitReview}
          onPayBalance={payBalance}
          paymentOptions={paymentOptions}
          isGuest={isGuest}
          onRefreshGuestOrders={refreshGuestOrders}
        />
      ) : null}

      {view === "profile" && !isGuest ? (
        <ProfileView
          auth={auth}
          wishlistProducts={products.filter((product) => wishlistSet.has(product.id))}
          coupons={coupons}
          notifications={notifications}
          supportTickets={supportTickets}
          orders={orders}
          onCreateSupport={createSupportTicket}
          notify={notify}
        />
      ) : null}

      {view === "profile" && isGuest ? (
        <GuestAccountPrompt onLoginClick={onLoginClick} />
      ) : null}

      {selectedProduct ? (
        <ProductModal
          product={selectedProduct}
          liked={wishlistSet.has(selectedProduct.id)}
          onClose={() => setSelectedProduct(null)}
          onAdd={() => addToCart(selectedProduct.id)}
          onWish={() => toggleWishlist(selectedProduct.id)}
        />
      ) : null}
    </div>
  );
}

function CustomerHeader({ user, isGuest, view, setView, filters, updateFilter, cartCount, notificationCount, onLogout, onLoginClick }) {
  return (
    <header className="topbar">
      <button className="logo-button" onClick={() => setView("shop")}>
        <span><Store size={22} /></span>
        <strong>StudentCart</strong>
      </button>

      <div className="delivery-chip">
        <MapPin size={16} />
        <span>Delivering to Bengaluru</span>
      </div>

      <label className="search-box">
        <Search size={18} />
        <input
          value={filters.search}
          onChange={(event) => updateFilter("search", event.target.value)}
          placeholder="Search products, brands, categories"
        />
      </label>

      <nav className="nav-actions desktop-nav" aria-label="Customer navigation">
        <CustomerNavButton active={view === "shop"} onClick={() => setView("shop")} icon={Store} label="Shop" />
        <CustomerNavButton active={view === "cart"} onClick={() => setView("cart")} icon={ShoppingCart} label="Cart" badge={cartCount} />
        <CustomerNavButton active={view === "orders"} onClick={() => setView("orders")} icon={Truck} label="Orders" />
        {isGuest ? (
          <>
            <CustomerNavButton active={view === "profile"} onClick={() => setView("profile")} icon={Heart} label="Saved" />
            <CustomerNavButton onClick={() => onLoginClick("login")} icon={LockKeyhole} label="Sign in" />
            <CustomerNavButton onClick={() => onLoginClick("signup")} icon={UserPlus} label="Sign up" />
          </>
        ) : (
          <>
            <CustomerNavButton active={view === "profile"} onClick={() => setView("profile")} icon={Bell} label="Alerts" badge={notificationCount} />
            <CustomerNavButton active={view === "profile"} onClick={() => setView("profile")} icon={User} label={user.name} />
            <IconButton label="Logout" icon={LogOut} onClick={onLogout} />
          </>
        )}
      </nav>

      <nav className="mobile-bottom-nav" aria-label="Customer mobile navigation">
        <CustomerNavButton active={view === "shop"} onClick={() => setView("shop")} icon={Store} label="Shop" />
        <CustomerNavButton active={view === "cart"} onClick={() => setView("cart")} icon={ShoppingCart} label="Cart" badge={cartCount} />
        <CustomerNavButton active={view === "orders"} onClick={() => setView("orders")} icon={Truck} label="Orders" />
        <CustomerNavButton active={view === "profile"} onClick={() => setView("profile")} icon={isGuest ? Heart : User} label={isGuest ? "Saved" : "Profile"} badge={isGuest ? undefined : notificationCount} />
        {isGuest ? (
          <CustomerNavButton onClick={() => onLoginClick("login")} icon={LockKeyhole} label="Sign in" />
        ) : (
          <CustomerNavButton onClick={onLogout} icon={LogOut} label="Sign out" />
        )}
      </nav>
    </header>
  );
}

function CustomerNavButton({ active, onClick, icon: Icon, label, badge }) {
  return (
    <button className={active ? "active" : ""} onClick={onClick} type="button">
      <Icon size={17} aria-hidden="true" />
      <span>{label}</span>
      {badge !== undefined ? <b>{badge}</b> : null}
    </button>
  );
}

function ActiveFilterChips({ filters, onClear }) {
  const chips = [
    filters.search ? `Search: ${filters.search}` : null,
    filters.category !== "All" ? `Category: ${filters.category}` : null,
    filters.subcategory ? `Subcategory: ${filters.subcategory}` : null,
    filters.brand ? `Brand: ${filters.brand}` : null,
    filters.minPrice ? `Min ${formatMoney(filters.minPrice)}` : null,
    filters.maxPrice ? `Max ${formatMoney(filters.maxPrice)}` : null,
    filters.rating ? `${filters.rating}+ stars` : null,
    filters.discount ? `${filters.discount}%+ off` : null
  ].filter(Boolean);

  if (!chips.length) return null;

  return (
    <div className="active-filters">
      {chips.map((chip) => <span key={chip}>{chip}</span>)}
      <button type="button" onClick={onClear}>Clear all</button>
    </div>
  );
}

function ShopHero({ user, products, categories, categoryDetails, filters, updateFilter, onAdd, onOpen }) {
  const heroProduct = products.find((product) => product.discount >= 20) || products[0];
  const topCategories = categories.filter((category) => category !== "All").slice(0, 6);
  const categoryCount = new Map(categoryDetails.map((category) => [category.name, category.count]));
  const firstName = user?.name && user.name !== "Guest customer" ? user.name.split(" ")[0] : "there";

  return (
    <section className="shop-hero">
      <div className="hero-media">
        <img src={heroImage} alt="Fast marketplace delivery" />
        <div className="hero-content">
          <span className="eyebrow">Quick commerce</span>
          <h1>Everything you need, delivered fast.</h1>
          <p>Hi {firstName}, shop electronics, fashion, beauty, home, sports, books, toys, pharmacy, and everyday essentials from one protected marketplace.</p>
          <div className="hero-actions">
            <AppButton icon={ShoppingCart} onClick={() => heroProduct && onAdd(heroProduct.id)}>Add today's pick</AppButton>
            {heroProduct ? <AppButton variant="soft" icon={Sparkles} onClick={() => onOpen(heroProduct)}>View deal</AppButton> : null}
          </div>
        </div>
      </div>

      <div className="promise-grid">
        {promiseCards.map(({ label, helper, icon: Icon }) => (
          <article key={label} className="promise-card">
            <Icon size={19} />
            <strong>{label}</strong>
            <span>{helper}</span>
          </article>
        ))}
      </div>

      <div className="category-rail" aria-label="Shop by category">
        {["All", ...topCategories].map((category) => (
          <button
            type="button"
            key={category}
            className={filters.category === category ? "active" : ""}
            onClick={() => updateFilter("category", category)}
          >
            <img src={categoryVisuals[category] || categoryVisuals.All} alt={category} />
            <span>{category}<small>{category === "All" ? "Every item" : `${categoryCount.get(category) || 0} items`}</small></span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ProductShelf({ title, eyebrow, products, wishlistSet, onAdd, onWish, onOpen }) {
  if (!products?.length) return null;

  return (
    <section className="product-shelf">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="shelf-scroll">
        {products.map((product) => (
          <ProductCard
            key={`${title}-${product.id}`}
            product={product}
            liked={wishlistSet.has(product.id)}
            onAdd={() => onAdd(product.id)}
            onWish={() => onWish(product.id)}
            onOpen={() => onOpen(product)}
            compact
          />
        ))}
      </div>
    </section>
  );
}

function ProductCard({ product, liked, onAdd, onWish, onOpen }) {
  const inStock = product.availableStock > 0;
  return (
    <article className="product-card">
      <button className="product-image" onClick={onOpen} aria-label={`Open ${product.name}`}>
        <img src={product.images[0] || defaultImage} alt={product.name} />
        {product.discount ? <span className="discount-badge">{product.discount}% off</span> : null}
      </button>
      <div className="product-body">
        <div className="product-meta">
          <span>{product.category}</span>
          <span><Star size={14} fill="currentColor" /> {product.rating}</span>
        </div>
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <div className="price-row">
          <strong>{formatMoney(product.finalPrice)}</strong>
          {product.discount ? <del>{formatMoney(product.price)}</del> : null}
        </div>
        <div className="product-actions">
          <AppButton icon={ShoppingCart} onClick={onAdd} disabled={!inStock}>{inStock ? "Add" : "Sold out"}</AppButton>
          <IconButton label={liked ? "Remove from wishlist" : "Add to wishlist"} icon={Heart} className={liked ? "liked" : ""} onClick={onWish} />
        </div>
      </div>
    </article>
  );
}

function ProductModal({ product, liked, onClose, onAdd, onWish }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <section className="product-modal">
        <IconButton label="Close product" icon={X} className="modal-close" onClick={onClose} />
        <div className="modal-image">
          <img src={product.images[0] || defaultImage} alt={product.name} />
        </div>
        <div className="modal-content">
          <span className="eyebrow">{product.brand} / {product.subcategory}</span>
          <h2>{product.name}</h2>
          <p>{product.description}</p>
          <div className="modal-facts">
            <span><Star size={16} fill="currentColor" /> {product.rating}</span>
            <span><Boxes size={16} /> {product.availableStock} available</span>
            <span><Truck size={16} /> Fast delivery</span>
          </div>
          <div className="price-row big">
            <strong>{formatMoney(product.finalPrice)}</strong>
            {product.discount ? <del>{formatMoney(product.price)}</del> : null}
          </div>
          <dl className="details-grid">
            <div><dt>SKU</dt><dd>{product.sku}</dd></div>
            <div><dt>Weight</dt><dd>{product.weight || "Not set"}</dd></div>
            <div><dt>Dimensions</dt><dd>{product.dimensions || "Not set"}</dd></div>
            <div><dt>Warehouse</dt><dd>{product.warehouse}</dd></div>
          </dl>
          <div className="product-actions">
            <AppButton icon={ShoppingCart} onClick={onAdd}>Add to cart</AppButton>
            <AppButton variant="soft" icon={Heart} onClick={onWish}>{liked ? "Wishlisted" : "Wishlist"}</AppButton>
          </div>
        </div>
      </section>
    </div>
  );
}

function CartView({ cart, coupons, user, isGuest, paymentOptions, onQuantity, onRemove, onApplyCoupon, onPlaceOrder }) {
  const [couponCode, setCouponCode] = useState("");
  const [manualReference, setManualReference] = useState("");
  const [customer, setCustomer] = useState({
    name: isGuest ? "" : user.name || "",
    phone: user.phone || "",
    email: user.email || ""
  });
  const [address, setAddress] = useState(user.addresses?.[0] || {
    label: "",
    line1: "",
    city: "",
    state: "",
    pincode: ""
  });

  const empty = !cart?.items?.length;
  const advanceAmount = cart?.advanceAmount ?? Math.ceil(Number(cart?.total || 0) * 0.5);
  const balanceAmount = cart?.balanceAmount ?? Math.max(0, Number(cart?.total || 0) - advanceAmount);
  const qrUrl = paymentOptions?.upi?.qrImageUrl || paymentQrImage;
  const payeeName = paymentOptions?.upi?.payeeName || "BharatPe UPI";
  const addressComplete = ["line1", "city", "state", "pincode"].every((key) => String(address[key] || "").trim());
  const customerComplete = String(customer.name || "").trim() && String(customer.phone || "").replace(/\D/g, "").length >= 7;
  const checkoutReady = addressComplete && customerComplete && manualReference.trim().length >= 6;

  function submitOrder() {
    onPlaceOrder(address, {
      method: "upi_qr",
      reference: manualReference,
      customer
    });
  }

  return (
    <main className="page-wrap">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Checkout</span>
          <h2>Your cart</h2>
        </div>
        <span className="status-pill">{cart?.items?.length || 0} items</span>
      </div>

      {empty ? (
        <div className="empty-state">Your cart is empty</div>
      ) : (
        <div className="checkout-layout">
          <section className="line-list">
            {cart.items.map((item) => (
              <article className="cart-line" key={item.productId}>
                <img src={item.image || defaultImage} alt={item.name} />
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.brand} / {item.category}</span>
                  <small>{formatMoney(item.unitPrice)} each</small>
                </div>
                <div className="quantity-control">
                  <IconButton label="Decrease quantity" icon={Minus} onClick={() => onQuantity(item.productId, item.quantity - 1)} />
                  <b>{item.quantity}</b>
                  <IconButton label="Increase quantity" icon={Plus} onClick={() => onQuantity(item.productId, item.quantity + 1)} />
                </div>
                <strong>{formatMoney(item.lineTotal)}</strong>
                <IconButton label="Remove item" icon={Trash2} onClick={() => onRemove(item.productId)} />
              </article>
            ))}
          </section>

          <aside className="checkout-panel">
            <h3>Coupons</h3>
            <div className="coupon-row">
              <input value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase())} placeholder="Coupon code" />
              <AppButton variant="soft" icon={Tag} onClick={() => onApplyCoupon(couponCode)}>Apply</AppButton>
            </div>
            <div className="coupon-list">
              {coupons.map((coupon) => (
                <button key={coupon.code} onClick={() => {
                  setCouponCode(coupon.code);
                  onApplyCoupon(coupon.code);
                }}>
                  <Percent size={15} />
                  <span>{coupon.code}</span>
                </button>
              ))}
            </div>

            <h3>Customer details</h3>
            <div className="customer-detail-grid">
              <input
                value={customer.name}
                onChange={(event) => setCustomer({ ...customer, name: event.target.value })}
                placeholder="Full name"
                required
              />
              <input
                value={customer.phone}
                onChange={(event) => setCustomer({ ...customer, phone: event.target.value })}
                placeholder="Phone/contact number"
                required
              />
              <input
                type="email"
                value={customer.email}
                onChange={(event) => setCustomer({ ...customer, email: event.target.value })}
                placeholder="Email address (optional)"
              />
            </div>

            <h3>Delivery address</h3>
            <div className="address-grid">
              {[
                ["label", "Label (optional)"],
                ["line1", "House, street, area"],
                ["city", "City"],
                ["state", "State"],
                ["pincode", "Pincode"]
              ].map(([key, placeholder]) => (
                <input
                  key={key}
                  value={address[key] || ""}
                  onChange={(event) => setAddress({ ...address, [key]: event.target.value })}
                  placeholder={placeholder}
                  required={key !== "label"}
                />
              ))}
            </div>

            <div className="bill">
              <span>Subtotal <b>{formatMoney(cart.subtotal)}</b></span>
              <span>Discount <b>-{formatMoney(cart.discountTotal)}</b></span>
              <span>GST <b>{formatMoney(cart.tax)}</b></span>
              <span>Delivery <b>{formatMoney(cart.deliveryFee)}</b></span>
              <strong>Total <b>{formatMoney(cart.total)}</b></strong>
              <strong>Pay now ({cart.advancePercent || 50}%) <b>{formatMoney(advanceAmount)}</b></strong>
              <span>Pay after delivery <b>{formatMoney(balanceAmount)}</b></span>
            </div>
            <section className="payment-box">
              <h3>Advance payment</h3>
              <div className="payment-options">
                <button type="button" className="active">
                  <QrCode size={18} />
                  <span>QR / UPI</span>
                </button>
              </div>
              <div className="qr-payment-card">
                <img src={qrUrl} alt={`${payeeName} payment QR`} />
                <div>
                  <strong>{payeeName}</strong>
                  <span>Scan and pay {formatMoney(advanceAmount)} advance, then enter the UPI reference ID.</span>
                </div>
                <input
                  value={manualReference}
                  onChange={(event) => setManualReference(event.target.value)}
                  placeholder="UPI transaction/reference ID"
                  required
                />
              </div>
              <p className="payment-note">The owner will verify this QR / UPI payment before processing the order.</p>
            </section>
            <AppButton
              icon={QrCode}
              onClick={submitOrder}
              disabled={!checkoutReady}
            >
              Submit QR payment reference
            </AppButton>
          </aside>
        </div>
      )}
    </main>
  );
}

function OrdersView({ orders, onCancel, onRefund, onInvoice, onReview, onPayBalance, paymentOptions, isGuest, onRefreshGuestOrders }) {
  const [review, setReview] = useState({ productId: "", rating: 5, comment: "" });
  const [balanceForms, setBalanceForms] = useState({});

  function updateBalanceForm(orderId, patch) {
    setBalanceForms((current) => ({
      ...current,
      [orderId]: {
        method: "upi_qr",
        reference: "",
        ...(current[orderId] || {}),
        ...patch
      }
    }));
  }

  return (
    <main className="page-wrap">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Orders</span>
          <h2>Tracking and history</h2>
        </div>
        <div className="toolbar-actions">
          {isGuest && orders.length ? (
            <AppButton variant="soft" icon={RefreshCw} onClick={onRefreshGuestOrders}>Refresh status</AppButton>
          ) : null}
          <span className="status-pill">{orders.length} orders</span>
        </div>
      </div>

      {isGuest && orders.length ? (
        <div className="guest-order-note">
          Guest orders are saved on this device. Owner updates can be refreshed here using the phone number you entered at checkout.
        </div>
      ) : null}

      <section className="order-list">
        {orders.map((order) => (
          <article className="order-panel" key={order.id}>
            <div className="order-head">
              <div>
                <strong>{order.id}</strong>
                <span>{formatDate(order.createdAt)} / {statusLabel(order.status)}</span>
              </div>
              <b>{formatMoney(order.total)}</b>
            </div>
            <PaymentSummary order={order} />
            <div className="order-items">
              {order.items.map((item) => (
                <span key={`${order.id}-${item.productId}`}>{item.name} x {item.quantity}</span>
              ))}
            </div>
            <div className="timeline">
              {order.statusHistory.map((step, index) => (
                <span key={`${order.id}-${step.status}-${index}`}>
                  <CheckCircle2 size={15} />
                  {statusLabel(step.status)}
                </span>
              ))}
            </div>
            <div className="order-actions">
              {!isGuest ? <AppButton variant="soft" icon={ReceiptText} onClick={() => onInvoice(order.id)}>Invoice</AppButton> : null}
              {!isGuest && !["delivered", "cancelled", "refunded", "refund_requested"].includes(order.status) ? (
                <AppButton variant="danger" icon={X} onClick={() => onCancel(order.id)}>Cancel</AppButton>
              ) : null}
              {!isGuest && ["delivered", "paid"].includes(order.status) ? (
                <AppButton variant="soft" icon={RefreshCw} onClick={() => onRefund(order.id)}>Refund</AppButton>
              ) : null}
            </div>
            {!isGuest && order.status === "delivered" && Number(order.payment?.dueAmount || 0) > 0 ? (
              <BalancePaymentForm
                order={order}
                paymentOptions={paymentOptions}
                value={balanceForms[order.id] || { method: "upi_qr", reference: "" }}
                onChange={(patch) => updateBalanceForm(order.id, patch)}
                onSubmit={() => onPayBalance(order.id, balanceForms[order.id] || { method: "upi_qr", reference: "" })}
              />
            ) : null}
            {!isGuest && order.status === "delivered" ? (
              <form className="review-form" onSubmit={(event) => {
                event.preventDefault();
                if (review.productId) onReview(review.productId, review.rating, review.comment);
              }}>
                <select value={review.productId} onChange={(event) => setReview({ ...review, productId: event.target.value })}>
                  <option value="">Review item</option>
                  {order.items.map((item) => <option key={item.productId} value={item.productId}>{item.name}</option>)}
                </select>
                <select value={review.rating} onChange={(event) => setReview({ ...review, rating: Number(event.target.value) })}>
                  {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}
                </select>
                <input value={review.comment} onChange={(event) => setReview({ ...review, comment: event.target.value })} placeholder="Review" />
                <AppButton variant="soft" icon={Star}>Save</AppButton>
              </form>
            ) : null}
          </article>
        ))}
      </section>
    </main>
  );
}

function PaymentSummary({ order }) {
  const paid = Number(order.payment?.paidAmount ?? 0);
  const due = Number(order.payment?.dueAmount ?? Math.max(0, Number(order.total || 0) - paid));
  return (
    <div className="payment-summary">
      <span>Advance: <b>{statusLabel(order.payment?.advanceStatus || "due")}</b></span>
      <span>Paid: <b>{formatMoney(paid)}</b></span>
      <span>Balance: <b>{formatMoney(due)}</b></span>
      <span>Status: <b>{statusLabel(order.payment?.status || "pending")}</b></span>
    </div>
  );
}

function BalancePaymentForm({ order, paymentOptions, value, onChange, onSubmit }) {
  const qrUrl = paymentOptions?.upi?.qrImageUrl || paymentQrImage;
  const payeeName = paymentOptions?.upi?.payeeName || "BharatPe UPI";
  const due = Number(order.payment?.dueAmount || 0);

  return (
    <section className="balance-payment">
      <div>
        <strong>Remaining payment due</strong>
        <span>{formatMoney(due)} is payable after delivery.</span>
      </div>
      <div className="payment-options compact">
        <button type="button" className="active" onClick={() => onChange({ method: "upi_qr" })}>
          <QrCode size={17} />
          <span>QR / UPI</span>
        </button>
      </div>
      <div className="qr-payment-card compact">
        <img src={qrUrl} alt={`${payeeName} payment QR`} />
        <input
          value={value.reference}
          onChange={(event) => onChange({ reference: event.target.value })}
          placeholder="Balance UPI reference ID"
        />
      </div>
      <AppButton
        variant="soft"
        icon={QrCode}
        onClick={onSubmit}
        disabled={String(value.reference || "").trim().length < 6}
      >
        Submit balance reference
      </AppButton>
    </section>
  );
}

function GuestAccountPrompt({ onLoginClick }) {
  return (
    <main className="page-wrap">
      <section className="guest-account-panel">
        <div>
          <span className="eyebrow">Optional account</span>
          <h2>Shop first, sign in only when you want</h2>
          <p>Create a customer account if you want saved profile details, support tickets, invoices, reviews, and synced order history across devices.</p>
        </div>
        <div className="guest-account-actions">
          <AppButton icon={LockKeyhole} onClick={() => onLoginClick("login")}>Customer or owner sign in</AppButton>
          <AppButton variant="soft" icon={UserPlus} onClick={() => onLoginClick("signup")}>Create customer account</AppButton>
        </div>
      </section>
    </main>
  );
}

function ProfileView({ auth, wishlistProducts, coupons, notifications, supportTickets, orders, onCreateSupport, notify }) {
  const [profile, setProfile] = useState({
    name: auth.user.name,
    phone: auth.user.phone || ""
  });
  const [address, setAddress] = useState({
    label: "",
    line1: "",
    city: "",
    state: "",
    pincode: ""
  });
  const [ticket, setTicket] = useState({
    orderId: "",
    subject: "",
    message: "",
    priority: "medium"
  });
  const [addresses, setAddresses] = useState(auth.user.addresses || []);

  async function saveProfile(event) {
    event.preventDefault();
    try {
      await apiFetch("/profile", { method: "PUT", body: profile });
      notify("Profile updated");
    } catch (error) {
      notify(error.message);
    }
  }

  async function addAddress(event) {
    event.preventDefault();
    try {
      const data = await apiFetch("/profile/addresses", { method: "POST", body: address });
      setAddresses(data.addresses);
      setAddress({ label: "", line1: "", city: "", state: "", pincode: "" });
      notify("Address saved");
    } catch (error) {
      notify(error.message);
    }
  }

  function submitTicket(event) {
    event.preventDefault();
    onCreateSupport(ticket);
    setTicket({ orderId: "", subject: "", message: "", priority: "medium" });
  }

  return (
    <main className="page-wrap profile-grid">
      <section className="profile-section">
        <div className="surface-toolbar">
          <div>
            <span className="eyebrow">Account</span>
            <h2>Profile</h2>
          </div>
        </div>
        <form className="form-grid" onSubmit={saveProfile}>
          <Field label="Name">
            <input value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} />
          </Field>
          <Field label="Phone">
            <input value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} />
          </Field>
          <AppButton icon={User}>Save profile</AppButton>
        </form>
      </section>

      <section className="profile-section">
        <div className="surface-toolbar">
          <div>
            <span className="eyebrow">Delivery</span>
            <h2>Addresses</h2>
          </div>
        </div>
        <form className="address-grid" onSubmit={addAddress}>
          {Object.keys(address).map((key) => (
            <input key={key} value={address[key]} onChange={(event) => setAddress({ ...address, [key]: event.target.value })} placeholder={key} />
          ))}
          <AppButton icon={MapPin}>Add address</AppButton>
        </form>
        <div className="compact-list">
          {addresses.map((item) => (
            <span key={item.id || item.line1}><MapPin size={14} /> {item.label}: {item.line1}, {item.city}</span>
          ))}
        </div>
      </section>

      <section className="profile-section">
        <div className="surface-toolbar">
          <div>
            <span className="eyebrow">Saved</span>
            <h2>Wishlist</h2>
          </div>
        </div>
        <div className="compact-list">
          {wishlistProducts.length ? wishlistProducts.map((product) => (
            <span key={product.id}><Heart size={14} /> {product.name} / {formatMoney(product.finalPrice)}</span>
          )) : <span>No wishlist items</span>}
        </div>
      </section>

      <section className="profile-section">
        <div className="surface-toolbar">
          <div>
            <span className="eyebrow">Benefits</span>
            <h2>Coupons</h2>
          </div>
        </div>
        <div className="compact-list">
          {coupons.map((coupon) => <span key={coupon.code}><Tag size={14} /> {coupon.code}: {coupon.label}</span>)}
        </div>
      </section>

      <section className="profile-section">
        <div className="surface-toolbar">
          <div>
            <span className="eyebrow">Updates</span>
            <h2>Notifications</h2>
          </div>
        </div>
        <div className="compact-list">
          {notifications.length ? notifications.map((notification) => (
            <span key={notification.id}><Bell size={14} /> {notification.title}: {notification.message}</span>
          )) : <span>No notifications</span>}
        </div>
      </section>

      <section className="profile-section support-section">
        <div className="surface-toolbar">
          <div>
            <span className="eyebrow">Help</span>
            <h2>Support center</h2>
          </div>
        </div>
        <form className="support-form" onSubmit={submitTicket}>
          <select value={ticket.orderId} onChange={(event) => setTicket({ ...ticket, orderId: event.target.value })}>
            <option value="">General request</option>
            {orders.map((order) => <option key={order.id} value={order.id}>{order.id} / {statusLabel(order.status)}</option>)}
          </select>
          <select value={ticket.priority} onChange={(event) => setTicket({ ...ticket, priority: event.target.value })}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <input value={ticket.subject} onChange={(event) => setTicket({ ...ticket, subject: event.target.value })} placeholder="Subject" required />
          <textarea value={ticket.message} onChange={(event) => setTicket({ ...ticket, message: event.target.value })} placeholder="Message" rows={3} required />
          <AppButton icon={Send}>Send ticket</AppButton>
        </form>
        <div className="compact-list ticket-list">
          {supportTickets.length ? supportTickets.map((item) => (
            <span key={item.id}><LifeBuoy size={14} /> {item.subject} / {statusLabel(item.status)}</span>
          )) : <span>No support tickets</span>}
        </div>
      </section>
    </main>
  );
}

function OwnerPortal({ auth, onLogout, notify }) {
  const [view, setView] = useState("dashboard");
  const [analytics, setAnalytics] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [payments, setPayments] = useState({ payments: [], summary: {} });
  const [refunds, setRefunds] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [ownerNotifications, setOwnerNotifications] = useState([]);
  const [reportSummary, setReportSummary] = useState(null);
  const [health, setHealth] = useState(null);
  const [backupState, setBackupState] = useState(null);
  const [form, setForm] = useState(emptyProductForm);
  const [editingId, setEditingId] = useState(null);
  const [couponForm, setCouponForm] = useState({
    code: "",
    label: "",
    discountType: "percentage",
    value: "",
    minOrder: "",
    maxDiscount: ""
  });

  useEffect(() => {
    loadOwnerData();
  }, []);

  async function loadOwnerData() {
    try {
      const [analyticsData, productData, orderData, customerData, couponData] = await Promise.all([
        apiFetch("/owner/analytics"),
        apiFetch("/owner/products"),
        apiFetch("/owner/orders"),
        apiFetch("/owner/customers"),
        apiFetch("/owner/coupons")
      ]);
      const [paymentData, refundData, invoiceData, supportData, notificationData, reportData, healthData, backupData] = await Promise.all([
        apiFetch("/owner/payments"),
        apiFetch("/owner/refunds"),
        apiFetch("/owner/invoices"),
        apiFetch("/owner/support/tickets"),
        apiFetch("/notifications"),
        apiFetch("/owner/reports/summary"),
        apiFetch("/owner/health"),
        apiFetch("/owner/backups")
      ]);
      setAnalytics(analyticsData);
      setProducts(productData.products);
      setOrders(orderData.orders);
      setCustomers(customerData.customers);
      setCoupons(couponData.coupons);
      setPayments(paymentData);
      setRefunds(refundData.refunds);
      setInvoices(invoiceData.invoices);
      setSupportTickets(supportData.tickets);
      setOwnerNotifications(notificationData.notifications);
      setReportSummary(reportData);
      setHealth(healthData);
      setBackupState(backupData);
    } catch (error) {
      notify(error.message);
    }
  }

  function editProduct(product) {
    setEditingId(product.id);
    setForm({
      ...emptyProductForm,
      ...product,
      images: (product.images || []).join(", "),
      tags: (product.tags || []).join(", ")
    });
    setView("products");
  }

  async function saveProduct(event) {
    event.preventDefault();
    try {
      const payload = {
        ...form,
        price: Number(form.price),
        discount: Number(form.discount),
        stock: Number(form.stock),
        reservedStock: Number(form.reservedStock)
      };
      if (editingId) {
        await apiFetch(`/owner/products/${editingId}`, { method: "PUT", body: payload });
        notify("Product updated");
      } else {
        await apiFetch("/owner/products", { method: "POST", body: payload });
        notify("Product added");
      }
      setForm(emptyProductForm);
      setEditingId(null);
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function uploadProductImages(images) {
    const data = await apiFetch("/owner/uploads/images", {
      method: "POST",
      body: { images }
    });
    notify(`${data.images.length} image${data.images.length === 1 ? "" : "s"} uploaded`);
    return data;
  }

  async function removeProduct(productId) {
    if (!window.confirm("Remove this product from the marketplace?")) return;
    try {
      await apiFetch(`/owner/products/${productId}`, { method: "DELETE" });
      notify("Product removed");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function toggleCoupon(code, active) {
    try {
      await apiFetch(`/owner/coupons/${code}`, {
        method: "PATCH",
        body: { active }
      });
      notify(active ? "Coupon activated" : "Coupon deactivated");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function removeCoupon(code) {
    if (!window.confirm(`Delete coupon ${code}?`)) return;
    try {
      await apiFetch(`/owner/coupons/${code}`, { method: "DELETE" });
      notify("Coupon deleted");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function updateOrderStatus(orderId, status) {
    try {
      const data = await apiFetch(`/owner/orders/${orderId}/status`, {
        method: "PATCH",
        body: { status }
      });
      setOrders((current) => current.map((order) => order.id === orderId ? data.order : order));
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function approveRefund(orderId) {
    try {
      await apiFetch(`/owner/refunds/${orderId}/approve`, {
        method: "POST",
        body: { note: "Approved from owner dashboard" }
      });
      notify("Refund approved");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function updatePaymentStatus(transactionId, status) {
    try {
      await apiFetch(`/owner/payments/${transactionId}/status`, {
        method: "PATCH",
        body: { status }
      });
      notify(status === "paid" ? "Payment verified" : "Payment rejected");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function updateSupportTicket(ticketId, payload) {
    try {
      await apiFetch(`/owner/support/tickets/${ticketId}`, {
        method: "PATCH",
        body: payload
      });
      notify("Support ticket updated");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function sendOwnerNotification(payload) {
    try {
      await apiFetch("/owner/notifications", {
        method: "POST",
        body: payload
      });
      notify("Notification sent");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function createBackup() {
    try {
      const data = await apiFetch("/owner/backups", {
        method: "POST",
        body: { reason: "manual-owner-dashboard" }
      });
      setBackupState((current) => ({ ...current, lastBackup: data.backup }));
      notify("Backup created");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  async function createCoupon(event) {
    event.preventDefault();
    try {
      await apiFetch("/owner/coupons", {
        method: "POST",
        body: {
          ...couponForm,
          value: Number(couponForm.value),
          minOrder: Number(couponForm.minOrder),
          maxDiscount: Number(couponForm.maxDiscount || couponForm.value)
        }
      });
      setCouponForm({ code: "", label: "", discountType: "percentage", value: "", minOrder: "", maxDiscount: "" });
      notify("Coupon created");
      loadOwnerData();
    } catch (error) {
      notify(error.message);
    }
  }

  function downloadReport(type = "orders") {
    const currentAuth = getStoredAuth();
    fetch(`${import.meta.env.VITE_API_URL || "/api"}/owner/reports/${type}.csv`, {
      headers: { Authorization: `Bearer ${currentAuth.accessToken}` }
    })
      .then((response) => response.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${type}-report.csv`;
        link.click();
        URL.revokeObjectURL(url);
      })
      .catch((error) => notify(error.message));
  }

  async function downloadOwnerInvoice(orderId) {
    try {
      const blob = await apiFetch(`/orders/${orderId}/invoice`, { responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${orderId}-invoice.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      notify(error.message);
    }
  }

  return (
    <div className="owner-shell">
      <aside className="owner-sidebar">
        <button className="logo-button" onClick={() => setView("dashboard")}>
          <span><Store size={22} /></span>
          <strong>StudentCart</strong>
        </button>
        <nav>
          <button className={view === "dashboard" ? "active" : ""} onClick={() => setView("dashboard")}><LayoutDashboard size={18} /> Dashboard</button>
          <button className={view === "products" ? "active" : ""} onClick={() => setView("products")}><PackagePlus size={18} /> Products</button>
          <button className={view === "orders" ? "active" : ""} onClick={() => setView("orders")}><ClipboardList size={18} /> Orders</button>
          <button className={view === "payments" ? "active" : ""} onClick={() => setView("payments")}><WalletCards size={18} /> Payments</button>
          <button className={view === "refunds" ? "active" : ""} onClick={() => setView("refunds")}><RefreshCw size={18} /> Refunds</button>
          <button className={view === "invoices" ? "active" : ""} onClick={() => setView("invoices")}><FileText size={18} /> Invoices</button>
          <button className={view === "customers" ? "active" : ""} onClick={() => setView("customers")}><Users size={18} /> Customers</button>
          <button className={view === "support" ? "active" : ""} onClick={() => setView("support")}><LifeBuoy size={18} /> Support</button>
          <button className={view === "coupons" ? "active" : ""} onClick={() => setView("coupons")}><Tag size={18} /> Coupons</button>
          <button className={view === "notifications" ? "active" : ""} onClick={() => setView("notifications")}><Megaphone size={18} /> Notify</button>
          <button className={view === "reports" ? "active" : ""} onClick={() => setView("reports")}><Activity size={18} /> Reports</button>
        </nav>
        <div className="owner-user">
          <span><ShieldCheck size={16} /> {auth.user.name}</span>
          <AppButton variant="soft" icon={LogOut} onClick={onLogout}>Logout</AppButton>
        </div>
      </aside>

      <main className="owner-main">
        {view === "dashboard" ? (
          <OwnerDashboard analytics={analytics} products={products} onRefresh={loadOwnerData} />
        ) : null}
        {view === "products" ? (
          <OwnerProducts
            products={products}
            form={form}
            setForm={setForm}
            editingId={editingId}
            onSave={saveProduct}
            onUploadImages={uploadProductImages}
            onEdit={editProduct}
            onDelete={removeProduct}
            onCancel={() => {
              setEditingId(null);
              setForm(emptyProductForm);
            }}
          />
        ) : null}
        {view === "orders" ? (
          <OwnerOrders orders={orders} onStatus={updateOrderStatus} onReport={downloadReport} />
        ) : null}
        {view === "payments" ? (
          <OwnerPayments payments={payments} onPaymentStatus={updatePaymentStatus} />
        ) : null}
        {view === "refunds" ? (
          <OwnerRefunds refunds={refunds} onApprove={approveRefund} />
        ) : null}
        {view === "invoices" ? (
          <OwnerInvoices invoices={invoices} onInvoice={downloadOwnerInvoice} />
        ) : null}
        {view === "customers" ? (
          <OwnerCustomers customers={customers} />
        ) : null}
        {view === "support" ? (
          <OwnerSupport tickets={supportTickets} onUpdate={updateSupportTicket} />
        ) : null}
        {view === "coupons" ? (
          <OwnerCoupons
            coupons={coupons}
            form={couponForm}
            setForm={setCouponForm}
            onCreate={createCoupon}
            onToggle={toggleCoupon}
            onDelete={removeCoupon}
          />
        ) : null}
        {view === "notifications" ? (
          <OwnerNotifications notifications={ownerNotifications} customers={customers} onSend={sendOwnerNotification} />
        ) : null}
        {view === "reports" ? (
          <OwnerReports reportSummary={reportSummary} health={health} backups={backupState} onDownload={downloadReport} onBackup={createBackup} />
        ) : null}
      </main>
    </div>
  );
}

function OwnerDashboard({ analytics, products, onRefresh }) {
  if (!analytics) {
    return <div className="empty-state">Loading dashboard</div>;
  }

  const summary = analytics.summary;
  return (
    <section className="dashboard-page">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Owner dashboard</span>
          <h1>Analytics</h1>
        </div>
        <AppButton variant="soft" icon={RefreshCw} onClick={onRefresh}>Refresh</AppButton>
      </div>

      <div className="stat-grid">
        <Stat label="Revenue" value={formatMoney(summary.revenue)} helper={`${summary.profitMargin}% margin`} icon={IndianRupee} />
        <Stat label="Orders" value={summary.ordersCount} helper={`${summary.pendingOrders} pending`} icon={ClipboardList} tone="blue" />
        <Stat label="Customers" value={summary.customersCount} helper={`${summary.retentionRate}% repeat`} icon={Users} tone="amber" />
        <Stat label="AOV" value={formatMoney(summary.averageOrderValue)} helper={`${summary.conversionRate}% conversion`} icon={BarChart3} tone="violet" />
        <Stat label="Inventory value" value={formatMoney(summary.inventoryValue)} helper={`${products.length} SKUs`} icon={Boxes} tone="cyan" />
        <Stat label="Refunds" value={summary.refunds} helper={`${summary.returnRate}% return rate`} icon={RefreshCw} tone="red" />
      </div>

      <div className="analytics-grid">
        <ChartPanel title="Sales trend">
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={analytics.trend}>
              <defs>
                <linearGradient id="sales" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0f9d58" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#0f9d58" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(value) => `${Math.round(value / 1000)}k`} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value) => formatMoney(value)} />
              <Area type="monotone" dataKey="revenue" stroke="#0f9d58" fill="url(#sales)" strokeWidth={3} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel title="Top products">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={analytics.topProducts}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-18} textAnchor="end" height={70} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="quantity" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel title="Revenue by category">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={analytics.revenueByCategory} dataKey="value" nameKey="name" innerRadius={58} outerRadius={92} paddingAngle={4}>
                {analytics.revenueByCategory.map((entry, index) => <Cell key={entry.name} fill={chartColors[index % chartColors.length]} />)}
              </Pie>
              <Tooltip formatter={(value) => formatMoney(value)} />
            </PieChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel title="Sales funnel">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={analytics.salesFunnel} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 12 }} />
              <YAxis dataKey="stage" type="category" width={90} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="value" fill="#f59e0b" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
      </div>

      <div className="insight-layout">
        <section className="insight-panel">
          <h3>AI insights</h3>
          {analytics.aiInsights.map((insight) => (
            <p key={insight}><CheckCircle2 size={16} /> {insight}</p>
          ))}
        </section>
        <section className="insight-panel">
          <h3>Low stock</h3>
          {analytics.lowStockProducts.length ? analytics.lowStockProducts.map((product) => (
            <p key={product.id}><AlertTriangle size={16} /> {product.name}: {product.availableStock} left</p>
          )) : <p><CheckCircle2 size={16} /> Stock levels are healthy</p>}
        </section>
        <section className="insight-panel">
          <h3>Forecast</h3>
          <p><BarChart3 size={16} /> Next month: {formatMoney(analytics.forecasts.nextMonthRevenue)}</p>
          <p><Boxes size={16} /> Runway: {analytics.forecasts.inventoryRunwayDays} days</p>
          <p><Percent size={16} /> Demand lift: {analytics.forecasts.demandLiftPercent}%</p>
        </section>
      </div>
    </section>
  );
}

function ChartPanel({ title, children }) {
  return (
    <section className="chart-panel">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function OwnerProducts({ products, form, setForm, editingId, onSave, onUploadImages, onEdit, onDelete, onCancel }) {
  const [uploading, setUploading] = useState(false);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const imageUrls = String(form.images || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const fields = [
    ["name", "Name"],
    ["price", "Price"],
    ["discount", "Discount %"],
    ["subcategory", "Subcategory"],
    ["brand", "Brand"],
    ["stock", "Stock"],
    ["reservedStock", "Reserved"],
    ["warehouse", "Warehouse"],
    ["supplier", "Supplier"],
    ["expiry", "Expiry"],
    ["sku", "SKU"],
    ["barcode", "Barcode"],
    ["weight", "Weight"],
    ["dimensions", "Dimensions"],
    ["tags", "Tags"]
  ];

  async function handleImageUpload(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const images = await Promise.all(files.map(async (file) => ({
        name: file.name,
        type: file.type,
        dataUrl: await readFileAsDataUrl(file)
      })));
      const data = await onUploadImages(images);
      const nextImages = [...imageUrls, ...(data.urls || [])];
      set("images", nextImages.join(", "));
    } catch (error) {
      window.alert(error.message);
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  function removeFormImage(url) {
    set("images", imageUrls.filter((item) => item !== url).join(", "));
  }

  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Catalog</span>
          <h1>Products and inventory</h1>
        </div>
      </div>

      <form className="product-form" onSubmit={onSave}>
        <Field label="Category">
          <select value={form.category || "General"} onChange={(event) => set("category", event.target.value)}>
            {ownerCategoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
          </select>
        </Field>
        {fields.map(([key, label]) => (
          <Field label={label} key={key}>
            <input
              type={["price", "discount", "stock", "reservedStock"].includes(key) ? "number" : key === "expiry" ? "date" : "text"}
              value={form[key] || ""}
              onChange={(event) => set(key, event.target.value)}
            />
          </Field>
        ))}
        <Field label="Images">
          <input value={form.images || ""} onChange={(event) => set("images", event.target.value)} placeholder="https://image-url, https://another-image-url" />
          <div className="image-upload-row">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              onChange={handleImageUpload}
              disabled={uploading}
            />
            <span><ImagePlus size={15} /> {uploading ? "Uploading images..." : "Upload from device"}</span>
          </div>
          {imageUrls.length ? (
            <div className="image-preview-strip">
              {imageUrls.map((url) => (
                <button type="button" key={url} onClick={() => removeFormImage(url)} title="Remove image">
                  <img src={url} alt="Product upload preview" />
                  <span><X size={13} /></span>
                </button>
              ))}
            </div>
          ) : null}
        </Field>
        <Field label="Description">
          <textarea value={form.description || ""} onChange={(event) => set("description", event.target.value)} rows={3} />
        </Field>
        <div className="form-actions">
          <AppButton icon={editingId ? Edit3 : PackagePlus}>{editingId ? "Update product" : "Add product"}</AppButton>
          {editingId ? <AppButton type="button" variant="soft" icon={X} onClick={onCancel}>Cancel edit</AppButton> : null}
        </div>
      </form>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Sold</th>
              <th>Warehouse</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id}>
                <td>
                  <div className="table-product">
                    <img src={product.images[0] || defaultImage} alt={product.name} />
                    <span><b>{product.name}</b><small>{product.category} / {product.brand}</small></span>
                  </div>
                </td>
                <td><b>{product.category}</b><br /><small>{product.subcategory || "Featured"}</small></td>
                <td>{formatMoney(product.finalPrice)}</td>
                <td><span className={product.availableStock <= 10 ? "stock-low" : ""}>{product.availableStock}</span></td>
                <td>{product.sold}</td>
                <td>{product.warehouse}</td>
                <td>
                  <div className="table-actions">
                    <IconButton label="Edit product" icon={Edit3} onClick={() => onEdit(product)} />
                    <AppButton variant="danger" icon={Trash2} onClick={() => onDelete(product.id)}>Remove</AppButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OwnerOrders({ orders, onStatus, onReport }) {
  const statuses = ["payment_review", "placed", "paid", "packed", "shipped", "out_for_delivery", "delivered", "cancelled", "refund_requested", "refunded"];

  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Operations</span>
          <h1>Orders, payments, refunds</h1>
        </div>
        <AppButton variant="soft" icon={Download} onClick={onReport}>Export CSV</AppButton>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Payment</th>
              <th>Status</th>
              <th>Total</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td><b>{order.id}</b></td>
                <td>
                  <b>{order.customer?.name || order.customerId}</b><br />
                  <small>{order.customer?.phone || "No phone"}{order.customer?.guest ? " / guest" : ""}</small><br />
                  <small>{order.address ? `${order.address.line1}, ${order.address.city}, ${order.address.state} ${order.address.pincode}` : "No address"}</small>
                </td>
                <td>{order.items.map((item) => `${item.name} x ${item.quantity}`).join(", ")}</td>
                <td>
                  <b>{order.payment.method}</b><br />
                  <small>{statusLabel(order.payment.status)} / paid {formatMoney(order.payment.paidAmount)} / due {formatMoney(order.payment.dueAmount)}</small>
                </td>
                <td>
                  <select value={order.status} onChange={(event) => onStatus(order.id, event.target.value)}>
                    {statuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                  </select>
                </td>
                <td>{formatMoney(order.total)}</td>
                <td>{formatDate(order.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OwnerPayments({ payments, onPaymentStatus }) {
  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Finance</span>
          <h1>Payments</h1>
        </div>
      </div>
      <div className="stat-grid mini">
        <Stat label="Collected" value={formatMoney(payments.summary?.collected)} helper="paid transactions" icon={WalletCards} />
        <Stat label="Pending" value={payments.summary?.pending || 0} helper="awaiting QR review" icon={QrCode} tone="amber" />
        <Stat label="Failed" value={payments.summary?.failed || 0} helper="needs retry" icon={AlertTriangle} tone="red" />
        <Stat label="Refunded" value={payments.summary?.refunded || 0} helper="settled refunds" icon={RefreshCw} tone="blue" />
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Transaction</th>
              <th>Order</th>
              <th>Customer</th>
              <th>Method</th>
              <th>Stage</th>
              <th>Reference</th>
              <th>Status</th>
              <th>Amount</th>
              <th>Date</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {(payments.payments || []).map((payment) => (
              <tr key={payment.id}>
                <td>{payment.id}</td>
                <td>{payment.orderId}</td>
                <td><b>{payment.customerName}</b><br /><small>{payment.customerPhone || payment.customerEmail || "No contact"}</small></td>
                <td>{payment.method}</td>
                <td>{statusLabel(payment.stage)}</td>
                <td>{payment.reference || "Auto verified"}</td>
                <td>{statusLabel(payment.status)}</td>
                <td>{formatMoney(payment.amount)}</td>
                <td>{formatDate(payment.createdAt)}</td>
                <td>
                  {payment.status === "pending" ? (
                    <div className="table-actions">
                      <AppButton variant="soft" icon={CheckCircle2} onClick={() => onPaymentStatus(payment.id, "paid")}>Verify</AppButton>
                      <AppButton variant="danger" icon={X} onClick={() => onPaymentStatus(payment.id, "failed")}>Reject</AppButton>
                    </div>
                  ) : (
                    <span className="status-pill">{statusLabel(payment.paymentStatus || payment.status)}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OwnerRefunds({ refunds, onApprove }) {
  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Finance</span>
          <h1>Refunds and cancellations</h1>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Method</th>
              <th>Date</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {refunds.map((refund) => (
              <tr key={refund.id}>
                <td>{refund.orderId}</td>
                <td><b>{refund.customerName}</b><br /><small>{refund.customerPhone || "No phone"}</small></td>
                <td>{formatMoney(refund.amount)}</td>
                <td>{statusLabel(refund.status)}</td>
                <td>{refund.method}</td>
                <td>{formatDate(refund.createdAt)}</td>
                <td>
                  {refund.status === "refund_requested" || refund.status === "cancelled" || refund.status === "refund_pending" ? (
                    <AppButton variant="soft" icon={CheckCircle2} onClick={() => onApprove(refund.orderId)}>Approve</AppButton>
                  ) : <span className="status-pill">Settled</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OwnerInvoices({ invoices, onInvoice }) {
  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Compliance</span>
          <h1>Invoices</h1>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Order</th>
              <th>Customer</th>
              <th>Tax</th>
              <th>Total</th>
              <th>Status</th>
              <th>PDF</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <tr key={invoice.invoiceNumber}>
                <td>{invoice.invoiceNumber}</td>
                <td>{invoice.orderId}</td>
                <td><b>{invoice.customerName}</b><br /><small>{invoice.customerPhone || invoice.customerEmail || "No contact"}</small></td>
                <td>{formatMoney(invoice.tax)}</td>
                <td>{formatMoney(invoice.total)}</td>
                <td>{statusLabel(invoice.paymentStatus)}</td>
                <td><IconButton label="Download invoice" icon={Download} onClick={() => onInvoice(invoice.orderId)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OwnerSupport({ tickets, onUpdate }) {
  const [replyByTicket, setReplyByTicket] = useState({});

  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Customer care</span>
          <h1>Support tickets</h1>
        </div>
      </div>
      <div className="support-board">
        {tickets.map((ticket) => (
          <article className="support-card" key={ticket.id}>
            <div className="order-head">
              <div>
                <strong>{ticket.subject}</strong>
                <span>{ticket.customerName} / {ticket.orderId || "General"}</span>
              </div>
              <span className="status-pill">{statusLabel(ticket.status)}</span>
            </div>
            <p>{ticket.message}</p>
            <div className="ticket-replies">
              {(ticket.replies || []).slice(-3).map((reply, index) => (
                <span key={`${ticket.id}-${index}`}><MessageCircle size={14} /> {reply.by}: {reply.message}</span>
              ))}
            </div>
            <div className="support-actions">
              <select value={ticket.status} onChange={(event) => onUpdate(ticket.id, { status: event.target.value })}>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
              <input
                value={replyByTicket[ticket.id] || ""}
                onChange={(event) => setReplyByTicket({ ...replyByTicket, [ticket.id]: event.target.value })}
                placeholder="Reply"
              />
              <AppButton variant="soft" icon={Send} onClick={() => {
                onUpdate(ticket.id, { status: ticket.status, reply: replyByTicket[ticket.id] || "" });
                setReplyByTicket({ ...replyByTicket, [ticket.id]: "" });
              }}>Reply</AppButton>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function OwnerCustomers({ customers }) {
  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">CRM</span>
          <h1>Customers</h1>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Orders</th>
              <th>Revenue</th>
              <th>Last order</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((customer) => (
              <tr key={customer.id}>
                <td>{customer.name}</td>
                <td>{customer.email}</td>
                <td>{customer.phone || "Not set"}</td>
                <td>{customer.ordersCount}</td>
                <td>{formatMoney(customer.revenue)}</td>
                <td>{formatDate(customer.lastOrderAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OwnerCoupons({ coupons, form, setForm, onCreate, onToggle, onDelete }) {
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Offers</span>
          <h1>Coupons</h1>
        </div>
      </div>

      <form className="coupon-form" onSubmit={onCreate}>
        <input value={form.code} onChange={(event) => set("code", event.target.value.toUpperCase())} placeholder="Code" />
        <input value={form.label} onChange={(event) => set("label", event.target.value)} placeholder="Label" />
        <select value={form.discountType} onChange={(event) => set("discountType", event.target.value)}>
          <option value="percentage">Percentage</option>
          <option value="fixed">Fixed</option>
        </select>
        <input type="number" value={form.value} onChange={(event) => set("value", event.target.value)} placeholder="Value" />
        <input type="number" value={form.minOrder} onChange={(event) => set("minOrder", event.target.value)} placeholder="Min order" />
        <input type="number" value={form.maxDiscount} onChange={(event) => set("maxDiscount", event.target.value)} placeholder="Max discount" />
        <AppButton icon={Tag}>Create coupon</AppButton>
      </form>

      <div className="coupon-cards">
        {coupons.map((coupon) => (
          <article key={coupon.code} className="coupon-card">
            <div className="coupon-card-head">
              <strong>{coupon.code}</strong>
              <span className={coupon.active ? "coupon-active" : "coupon-inactive"}>{coupon.active ? "Active" : "Inactive"}</span>
            </div>
            <span>{coupon.label}</span>
            <small>{coupon.discountType} / {coupon.value} / min {formatMoney(coupon.minOrder)}</small>
            <div className="coupon-actions">
              <AppButton type="button" variant="soft" icon={coupon.active ? X : CheckCircle2} onClick={() => onToggle(coupon.code, !coupon.active)}>
                {coupon.active ? "Deactivate" : "Activate"}
              </AppButton>
              <AppButton type="button" variant="danger" icon={Trash2} onClick={() => onDelete(coupon.code)}>Delete</AppButton>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function OwnerNotifications({ notifications, customers, onSend }) {
  const [message, setMessage] = useState({
    userId: "all-customers",
    title: "",
    message: ""
  });

  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Engagement</span>
          <h1>Notifications</h1>
        </div>
      </div>
      <form className="notification-form" onSubmit={(event) => {
        event.preventDefault();
        onSend(message);
        setMessage({ userId: "all-customers", title: "", message: "" });
      }}>
        <select value={message.userId} onChange={(event) => setMessage({ ...message, userId: event.target.value })}>
          <option value="all-customers">All customers</option>
          {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
        </select>
        <input value={message.title} onChange={(event) => setMessage({ ...message, title: event.target.value })} placeholder="Title" required />
        <input value={message.message} onChange={(event) => setMessage({ ...message, message: event.target.value })} placeholder="Message" required />
        <AppButton icon={Megaphone}>Send</AppButton>
      </form>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Message</th>
              <th>User</th>
              <th>Read</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {notifications.map((notification) => (
              <tr key={notification.id}>
                <td>{notification.title}</td>
                <td>{notification.message}</td>
                <td>{notification.userId}</td>
                <td>{notification.read ? "Yes" : "No"}</td>
                <td>{formatDate(notification.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OwnerReports({ reportSummary, health, backups, onDownload, onBackup }) {
  if (!reportSummary || !health) {
    return <div className="empty-state">Loading reports</div>;
  }

  return (
    <section className="owner-section">
      <div className="surface-toolbar">
        <div>
          <span className="eyebrow">Control room</span>
          <h1>Reports and launch health</h1>
        </div>
      </div>
      <div className="report-actions">
        <AppButton variant="soft" icon={Download} onClick={() => onDownload("orders")}>Orders CSV</AppButton>
        <AppButton variant="soft" icon={Download} onClick={() => onDownload("products")}>Products CSV</AppButton>
        <AppButton variant="soft" icon={Download} onClick={() => onDownload("payments")}>Payments CSV</AppButton>
        <AppButton variant="soft" icon={ShieldCheck} onClick={onBackup}>Create backup</AppButton>
      </div>

      <div className="launch-grid">
        <section className="launch-score">
          <span>Launch readiness</span>
          <strong>{health.score}%</strong>
          <p>Security, payments, support, stock, and refund checks.</p>
        </section>
        <section className="launch-score">
          <span>Backups</span>
          <strong>{backups?.enabled ? "On" : "Off"}</strong>
          <p>{backups?.lastBackup ? `Last backup ${formatDate(backups.lastBackup.createdAt)}` : "No backup has been created yet."}</p>
        </section>
        <section className="health-list">
          {health.checks.map((check) => (
            <span key={check.label} className={`health-${check.status}`}>
              <ShieldCheck size={15} /> {check.label} / {statusLabel(check.status)} {check.count ? `(${check.count})` : ""}
            </span>
          ))}
        </section>
      </div>

      <div className="analytics-grid">
        <ChartPanel title="Revenue by city">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={reportSummary.analytics.revenueByCity}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(value) => `${Math.round(value / 1000)}k`} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value) => formatMoney(value)} />
              <Bar dataKey="value" fill="#0891b2" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="Revenue by brand">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={reportSummary.analytics.revenueByBrand}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(value) => `${Math.round(value / 1000)}k`} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value) => formatMoney(value)} />
              <Bar dataKey="value" fill="#7c3aed" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
      </div>

      <div className="table-wrap audit-table">
        <table>
          <thead>
            <tr>
              <th>Action</th>
              <th>Entity</th>
              <th>Actor</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {reportSummary.auditLogs.map((log) => (
              <tr key={log.id}>
                <td>{log.action}</td>
                <td>{log.entity} / {log.entityId}</td>
                <td>{log.actorId}</td>
                <td>{formatDate(log.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default App;
