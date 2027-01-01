"use strict";
const $ = (id) => document.getElementById(id);
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const money = (v) => inr.format(Number(v || 0));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const slugify = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const productImageSrc = (p) => p?.image_url || `images/${p?.slug || slugify(p?.name)}.jpg`;
const tileHtml = (p, cls = "product-tile", extra = "") =>
  `<div class="${cls}" ${extra} style="background:${esc(p.colour || "#243B53")}">` +
  `<span class="tile-initials" aria-hidden="true">${esc(initials(p.name || "?"))}</span>` +
  `<img class="product-img" src="${esc(productImageSrc(p))}" alt="${esc(p.name || "Product")}" loading="lazy" decoding="async" onerror="this.remove()"></div>`;
const FREE_ABOVE = 999, SHIP_FEE = 79;
const STEPS = ["placed", "confirmed", "shipped", "delivered"];

let token = localStorage.getItem("northlane_token") || "";
let currentUser = null;
let products = [];
let cart = JSON.parse(localStorage.getItem("northlane_cart") || "[]");
let modalProduct = null;
let adminProducts = [];

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Token ${token}`;
  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  let data = null;
  try { data = await res.json(); } catch (e) { /* 204 etc */ }
  if (!res.ok) {
    const msg = data?.detail || Object.values(data || {}).flat().join(" ") || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

function show(view) {
  for (const v of ["shop", "auth", "cart", "orders", "admin"]) {
    $(`${v}View`).classList.toggle("hidden", v !== view);
  }
  document.querySelectorAll(".nav-btn").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === view));
  window.scrollTo({ top: 0 });
  if (view === "orders") loadOrders();
  if (view === "admin") loadAdmin();
  if (view === "cart") renderCart();
}

function saveCart() {
  localStorage.setItem("northlane_cart", JSON.stringify(cart));
  $("cartCount").textContent = cart.reduce((n, i) => n + i.quantity, 0);
}
function addToCart(product, qty = 1) {
  const line = cart.find((i) => i.product_id === product.id);
  const next = (line ? line.quantity : 0) + qty;
  if (next > product.stock) { alert(`Only ${product.stock} in stock for ${product.name}.`); return; }
  if (line) line.quantity = next;
  else cart.push({ product_id: product.id, name: product.name, price: Number(product.price),
                   colour: product.colour, slug: product.slug || slugify(product.name), image_url: product.image_url || "", stock: product.stock, quantity: qty });
  saveCart();
  $("cartBtn").textContent = "Added ✓ Cart ";
  const badge = document.createElement("span");
  badge.className = "cart-count"; badge.id = "cartCount";
  badge.textContent = cart.reduce((n, i) => n + i.quantity, 0);
  $("cartBtn").appendChild(badge);
  setTimeout(() => { $("cartBtn").innerHTML = `Cart <span id="cartCount" class="cart-count">${cart.reduce((n, i) => n + i.quantity, 0)}</span>`; }, 1200);
}

/* ---------- Shop ---------- */
async function loadProducts() {
  const q = new URLSearchParams({
    search: $("searchInput").value.trim(),
    category: $("categorySelect").value,
    sort: $("sortSelect").value,
  });
  try {
    const data = await api(`/api/products/?${q}`);
    products = data.products;
    const sel = $("categorySelect"), current = sel.value;
    sel.innerHTML = `<option value="">All categories</option>` +
      data.categories.map((c) => `<option ${c === current ? "selected" : ""}>${esc(c)}</option>`).join("");
    renderProducts();
    $("shopStatus").textContent = `${products.length} product${products.length === 1 ? "" : "s"}`;
  } catch (e) {
    $("shopStatus").textContent = `Could not load products: ${e.message} (server may still be waking up — refresh in a minute)`;
  }
}
function renderProducts() {
  $("emptyShop").classList.toggle("hidden", products.length > 0);
  $("productGrid").innerHTML = products.map((p) => {
    const off = p.compare_price && Number(p.compare_price) > Number(p.price)
      ? Math.round((1 - p.price / p.compare_price) * 100) : 0;
    return `<article class="product-card">
      ${tileHtml(p, "product-tile", `data-open="${p.id}"`)}
      <div class="product-body">
        <span class="tag">${esc(p.category)}</span>
        <div class="product-name" data-open="${p.id}">${esc(p.name)}</div>
        <div class="muted">★ ${esc(p.rating)}</div>
        <p class="price-line"><strong>${money(p.price)}</strong>
          ${off ? `<s class="muted">${money(p.compare_price)}</s> <span class="off">${off}% off</span>` : ""}</p>
        ${p.stock === 0 ? `<span class="tag out">Out of stock</span>`
          : p.stock <= 5 ? `<span class="tag low">Only ${p.stock} left</span>` : ""}
        <button type="button" class="btn btn-dark" data-add="${p.id}" ${p.stock === 0 ? "disabled" : ""}>
          ${p.stock === 0 ? "Out of stock" : "Add to cart"}</button>
      </div></article>`;
  }).join("");
  document.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () =>
    addToCart(products.find((p) => p.id === Number(b.dataset.add)))));
  document.querySelectorAll("[data-open]").forEach((el) => el.addEventListener("click", () =>
    openProduct(products.find((p) => p.id === Number(el.dataset.open)))));
}
function openProduct(p) {
  if (!p) return;
  modalProduct = p;
  $("modalTile").style.background = p.colour;
  $("modalTile").innerHTML = `<span class="tile-initials" aria-hidden="true">${esc(initials(p.name))}</span>` +
    `<img class="product-img" src="${esc(productImageSrc(p))}" alt="${esc(p.name)}" decoding="async" onerror="this.remove()">`;
  $("modalCategory").textContent = p.category;
  $("modalName").textContent = p.name;
  $("modalRating").textContent = `★ ${p.rating} rating`;
  $("modalDescription").textContent = p.description;
  $("modalPrice").textContent = money(p.price);
  $("modalCompare").textContent = p.compare_price ? money(p.compare_price) : "";
  $("modalStock").textContent = p.stock > 0 ? `${p.stock} in stock` : "Out of stock";
  $("modalAddBtn").disabled = p.stock === 0;
  $("modalAddBtn").textContent = p.stock === 0 ? "Out of stock" : "Add to cart";
  $("productModal").classList.remove("hidden");
}

/* ---------- Cart & checkout ---------- */
function cartTotals() {
  const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const shipping = subtotal === 0 || subtotal >= FREE_ABOVE ? 0 : SHIP_FEE;
  return { subtotal, shipping, total: subtotal + shipping };
}
function renderCart() {
  $("emptyCart").classList.toggle("hidden", cart.length > 0);
  $("cartList").innerHTML = cart.map((i) => `<li class="cart-item">
      ${tileHtml(i, "cart-thumb")}
      <div class="cart-main"><strong>${esc(i.name)}</strong>
        <div class="muted">${money(i.price)} each</div></div>
      <div class="qty">
        <button type="button" data-dec="${i.product_id}">−</button>
        <strong>${i.quantity}</strong>
        <button type="button" data-inc="${i.product_id}">+</button>
      </div>
      <strong>${money(i.price * i.quantity)}</strong>
      <button type="button" class="icon-btn danger" data-remove="${i.product_id}">Remove</button>
    </li>`).join("");
  const t = cartTotals();
  $("cartSubtotal").textContent = money(t.subtotal);
  $("cartShipping").textContent = t.shipping === 0 ? "FREE" : money(t.shipping);
  $("cartTotal").textContent = money(t.total);
  $("freeShipHint").textContent = t.subtotal > 0 && t.subtotal < FREE_ABOVE
    ? `Add ${money(FREE_ABOVE - t.subtotal)} more for free shipping.` : "";
  document.querySelectorAll("[data-inc]").forEach((b) => b.addEventListener("click", () => {
    const line = cart.find((i) => i.product_id === Number(b.dataset.inc));
    if (line.quantity < line.stock) line.quantity += 1; saveCart(); renderCart();
  }));
  document.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => {
    const line = cart.find((i) => i.product_id === Number(b.dataset.dec));
    line.quantity -= 1;
    if (line.quantity <= 0) cart = cart.filter((i) => i !== line);
    saveCart(); renderCart();
  }));
  document.querySelectorAll("[data-remove]").forEach((b) => b.addEventListener("click", () => {
    cart = cart.filter((i) => i.product_id !== Number(b.dataset.remove));
    saveCart(); renderCart();
  }));
}

async function placeOrder(event) {
  event.preventDefault();
  $("checkoutError").textContent = ""; $("checkoutSuccess").textContent = "";
  if (!cart.length) { $("checkoutError").textContent = "Your cart is empty."; return; }
  if (!token) { show("auth"); $("authError").textContent = "Please log in to place your order. Your cart is saved."; return; }
  $("placeOrderBtn").disabled = true;
  try {
    const order = await api("/api/orders/checkout/", {
      method: "POST",
      body: JSON.stringify({
        customer_name: $("coName").value.trim(), phone: $("coPhone").value.trim(),
        address: $("coAddress").value.trim(), city: $("coCity").value.trim(),
        pincode: $("coPincode").value.trim(),
        payment_method: document.querySelector("input[name=pay]:checked").value,
        items: cart.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
      }),
    });
    cart = []; saveCart(); renderCart();
    $("checkoutSuccess").textContent =
      `Order #${order.id} placed successfully. Total ${money(order.total)}` +
      (order.transaction_id ? ` · Test transaction ${order.transaction_id}` : " · Pay on delivery") +
      ". See My Orders for tracking.";
    loadProducts();
  } catch (e) {
    $("checkoutError").textContent = e.message;
  } finally { $("placeOrderBtn").disabled = false; }
}

/* ---------- Orders ---------- */
function timeline(status) {
  if (status === "cancelled") return `<p class="status cancelled">This order was cancelled.</p>`;
  const idx = STEPS.indexOf(status);
  return `<div class="timeline">${STEPS.map((s, i) =>
    `<div class="step ${i <= idx ? "done" : ""}">${s[0].toUpperCase() + s.slice(1)}</div>`).join("")}</div>`;
}
function orderCard(o, admin = false) {
  const date = new Date(o.created_at).toLocaleDateString("en-IN",
    { day: "numeric", month: "short", year: "numeric" });
  return `<article class="order-card">
    <div class="order-head">
      <strong>Order #${o.id}</strong>
      <span class="muted">${date}</span>
      <span class="status ${esc(o.status)}">${esc(o.status)}</span>
      <strong>${money(o.total)}</strong>
    </div>
    <div class="order-items">${o.items.map((i) =>
      `${esc(i.product_name)} × ${i.quantity} — ${money(i.line_total)}`).join("<br>")}</div>
    <div class="muted">Subtotal ${money(o.subtotal)} · Shipping ${Number(o.shipping) === 0 ? "FREE" : money(o.shipping)}
      · Payment: ${esc(o.payment_method.replace("_", " "))} (${esc(o.payment_status.replace("_", " "))})
      ${o.transaction_id ? `· ${esc(o.transaction_id)}` : ""}</div>
    <div class="muted">Deliver to: ${esc(o.customer_name)}, ${esc(o.address)}, ${esc(o.city)} — ${esc(o.pincode)} · ${esc(o.phone)}
      ${admin ? `<br>Customer account: ${esc(o.username)}${o.user_email ? ` (${esc(o.user_email)})` : ""}` : ""}</div>
    ${timeline(o.status)}
    ${!admin && ["placed", "confirmed"].includes(o.status)
      ? `<button type="button" class="icon-btn danger" data-cancel="${o.id}">Cancel order</button>` : ""}
    ${admin ? `<label style="margin:10px 0 0">Update status
      <select data-status-for="${o.id}" style="width:auto">
        ${[...STEPS, "cancelled"].map((s) =>
          `<option value="${s}" ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}
      </select></label>` : ""}
  </article>`;
}
async function loadOrders() {
  if (!token) { $("ordersStatus").textContent = "Log in to see your orders."; $("ordersList").innerHTML = ""; return; }
  $("ordersStatus").textContent = "Loading your orders…";
  try {
    const orders = await api("/api/orders/");
    $("ordersStatus").textContent = "";
    $("emptyOrders").classList.toggle("hidden", orders.length > 0);
    $("ordersList").innerHTML = orders.map((o) => orderCard(o)).join("");
    document.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Cancel this order? Stock will be restored.")) return;
      try { await api(`/api/orders/${b.dataset.cancel}/cancel/`, { method: "POST" }); loadOrders(); loadProducts(); }
      catch (e) { alert(e.message); }
    }));
  } catch (e) { $("ordersStatus").textContent = e.message; }
}

/* ---------- Admin ---------- */
async function loadAdmin() {
  if (!currentUser?.is_admin) return;
  try {
    const [stats, orders, prods, customers] = await Promise.all([
      api("/api/admin/stats/"), api("/api/admin/orders/"),
      api("/api/admin/products/"), api("/api/admin/customers/"),
    ]);
    $("statProducts").textContent = stats.products;
    $("statOrders").textContent = stats.orders;
    $("statRevenue").textContent = money(stats.revenue);
    $("statCustomers").textContent = stats.customers;
    $("statLowStock").textContent = stats.low_stock;
    $("emptyAdminOrders").classList.toggle("hidden", orders.length > 0);
    $("adminOrdersList").innerHTML = orders.map((o) => orderCard(o, true)).join("");
    document.querySelectorAll("[data-status-for]").forEach((sel) =>
      sel.addEventListener("change", async () => {
        try {
          await api(`/api/admin/orders/${sel.dataset.statusFor}/status/`,
            { method: "PATCH", body: JSON.stringify({ status: sel.value }) });
          loadAdmin(); loadProducts();
        } catch (e) { alert(e.message); loadAdmin(); }
      }));
    adminProducts = prods;
    $("adminProductsList").innerHTML = prods.map((p) => `<div class="admin-row">
        ${tileHtml(p, "cart-thumb admin-thumb")}
        <div><strong>${esc(p.name)}</strong>
          <div class="muted">${esc(p.category)} · ${money(p.price)} · Stock ${p.stock}${p.is_active ? "" : " · Inactive"}</div></div>
        <div>
          <button type="button" class="icon-btn" data-edit-product="${p.id}">Edit</button>
          <button type="button" class="icon-btn danger" data-delete-product="${p.id}">Delete</button>
        </div></div>`).join("");
    document.querySelectorAll("[data-edit-product]").forEach((b) => b.addEventListener("click", () => {
      const p = adminProducts.find((x) => x.id === Number(b.dataset.editProduct));
      $("pfId").value = p.id; $("pfName").value = p.name; $("pfCategory").value = p.category;
      $("pfDescription").value = p.description; $("pfPrice").value = p.price;
      $("pfCompare").value = p.compare_price || ""; $("pfStock").value = p.stock;
      $("productFormTitle").textContent = `Edit: ${p.name}`;
      $("pfSaveBtn").textContent = "Save changes";
      $("pfCancelBtn").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }));
    document.querySelectorAll("[data-delete-product]").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Delete this product?")) return;
      try { await api(`/api/admin/products/${b.dataset.deleteProduct}/`, { method: "DELETE" }); loadAdmin(); loadProducts(); }
      catch (e) { alert(e.message); }
    }));
    $("emptyAdminCustomers").classList.toggle("hidden", customers.length > 0);
    $("adminCustomersList").innerHTML = customers.map((c) => `<div class="admin-row">
        <div><strong>${esc(c.first_name || c.username)}</strong>
          <div class="muted">@${esc(c.username)}${c.email ? ` · ${esc(c.email)}` : ""}</div></div>
        <span class="tag">${c.order_count} order${c.order_count === 1 ? "" : "s"}</span>
      </div>`).join("");
  } catch (e) { alert(e.message); }
}
function resetProductForm() {
  $("productForm").reset(); $("pfId").value = "";
  $("productFormTitle").textContent = "Add product";
  $("pfSaveBtn").textContent = "Add product";
  $("pfCancelBtn").classList.add("hidden");
  $("productError").textContent = "";
}
async function saveProduct(event) {
  event.preventDefault();
  const id = $("pfId").value;
  const body = {
    name: $("pfName").value.trim(), category: $("pfCategory").value.trim(),
    description: $("pfDescription").value.trim(), price: $("pfPrice").value,
    compare_price: $("pfCompare").value || null, stock: Number($("pfStock").value),
  };
  try {
    await api(id ? `/api/admin/products/${id}/` : "/api/admin/products/",
      { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
    resetProductForm(); loadAdmin(); loadProducts();
  } catch (e) { $("productError").textContent = e.message; }
}

/* ---------- Auth ---------- */
function setUser(user) {
  currentUser = user;
  $("userLabel").textContent = user ? `Hi, ${user.first_name || user.username}${user.is_admin ? " (Admin)" : ""}` : "";
  $("authBtn").textContent = user ? "Log out" : "Log in";
  $("adminNavBtn").classList.toggle("hidden", !user?.is_admin);
  if (user && !$("coName").value) $("coName").value = user.first_name || "";
}
async function handleAuth(event, path) {
  event.preventDefault();
  $("authError").textContent = "";
  const data = Object.fromEntries(new FormData(event.target).entries());
  try {
    const res = await api(path, { method: "POST", body: JSON.stringify(data) });
    token = res.token; localStorage.setItem("northlane_token", token);
    setUser(res.user);
    show(cart.length ? "cart" : "shop");
  } catch (e) { $("authError").textContent = e.message; }
}
async function initAuth() {
  if (!token) { setUser(null); return; }
  try { setUser(await api("/api/auth/me/")); }
  catch (e) { token = ""; localStorage.removeItem("northlane_token"); setUser(null); }
}

/* ---------- Wiring ---------- */
document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.view === "orders" && !token) { show("auth"); return; }
  show(b.dataset.view);
}));
$("brandLink").addEventListener("click", (e) => { e.preventDefault(); show("shop"); });
$("cartBtn").addEventListener("click", () => show("cart"));
$("continueShoppingBtn").addEventListener("click", () => show("shop"));
$("authBtn").addEventListener("click", async () => {
  if (!token) { show("auth"); return; }
  try { await api("/api/auth/logout/", { method: "POST" }); } catch (e) { /* already out */ }
  token = ""; localStorage.removeItem("northlane_token"); setUser(null); show("shop");
});
$("tabLogin").addEventListener("click", () => {
  $("tabLogin").classList.add("active"); $("tabRegister").classList.remove("active");
  $("loginForm").classList.remove("hidden"); $("registerForm").classList.add("hidden");
});
$("tabRegister").addEventListener("click", () => {
  $("tabRegister").classList.add("active"); $("tabLogin").classList.remove("active");
  $("registerForm").classList.remove("hidden"); $("loginForm").classList.add("hidden");
});
$("loginForm").addEventListener("submit", (e) => handleAuth(e, "/api/auth/login/"));
$("registerForm").addEventListener("submit", (e) => handleAuth(e, "/api/auth/register/"));
$("checkoutForm").addEventListener("submit", placeOrder);
$("productForm").addEventListener("submit", saveProduct);
$("pfCancelBtn").addEventListener("click", resetProductForm);
let searchTimer;
$("searchInput").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadProducts, 300); });
$("categorySelect").addEventListener("change", loadProducts);
$("sortSelect").addEventListener("change", loadProducts);
$("modalCloseBtn").addEventListener("click", () => $("productModal").classList.add("hidden"));
$("productModal").addEventListener("click", (e) => {
  if (e.target === $("productModal")) $("productModal").classList.add("hidden");
});
$("modalAddBtn").addEventListener("click", () => {
  if (modalProduct) { addToCart(modalProduct); $("productModal").classList.add("hidden"); }
});
document.querySelectorAll("[data-admin-tab]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("[data-admin-tab]").forEach((x) => x.classList.toggle("active", x === b));
  for (const t of ["orders", "products", "customers"]) {
    $(`admin${t[0].toUpperCase() + t.slice(1)}Pane`).classList.toggle("hidden", t !== b.dataset.adminTab);
  }
}));

saveCart();
initAuth();
loadProducts();
show("shop");

/* ---------- UI animation enhancements (safe: never break the app) ---------- */
(function enhanceUi() {
  try {
    var reduced = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* Header shadow once the page scrolls */
    var header = document.querySelector(".site-header");
    if (header) {
      var onScroll = function () {
        header.classList.toggle("scrolled", window.scrollY > 8);
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    /* Shimmer while products are loading */
    var shopStatus = document.getElementById("shopStatus");
    if (shopStatus && "MutationObserver" in window) {
      var syncLoading = function () {
        shopStatus.classList.toggle(
          "loading", /loading/i.test(shopStatus.textContent || ""));
      };
      new MutationObserver(syncLoading)
        .observe(shopStatus, { childList: true, characterData: true, subtree: true });
      syncLoading();
    }

    /* Success message pop when an order is placed */
    var success = document.getElementById("checkoutSuccess");
    if (success && "MutationObserver" in window) {
      new MutationObserver(function () {
        if ((success.textContent || "").trim()) {
          success.classList.remove("show");
          void success.offsetWidth; /* restart animation */
          success.classList.add("show");
        }
      }).observe(success, { childList: true, characterData: true, subtree: true });
    }

    /* Cart badge pulse whenever the count changes */
    var cartBtn = document.getElementById("cartBtn");
    if (cartBtn && "MutationObserver" in window && !reduced) {
      var lastCount = null;
      new MutationObserver(function () {
        var badge = document.getElementById("cartCount");
        if (!badge) return;
        var value = badge.textContent;
        if (lastCount !== null && value !== lastCount) {
          badge.classList.remove("pulse");
          void badge.offsetWidth;
          badge.classList.add("pulse");
        }
        lastCount = value;
      }).observe(cartBtn, { childList: true, characterData: true, subtree: true });
    }

    /* Staggered reveal-on-scroll for cards (incl. dynamically added ones).
       Content is only hidden after JS confirms IntersectionObserver works,
       and a safety timer reveals everything even if observation fails. */
    if (reduced || !("IntersectionObserver" in window)) return;
    var SELECTOR = ".product-card, .order-card, .admin-row, .stat";
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        io.unobserve(el);
        el.classList.add("revealed");
        setTimeout(function () {
          el.classList.remove("reveal-init", "revealed");
          el.style.removeProperty("--reveal-delay");
        }, 900);
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -24px 0px" });

    var watch = function (root) {
      (root || document).querySelectorAll(SELECTOR).forEach(function (el, i) {
        if (el.dataset.revealWatched) return;
        el.dataset.revealWatched = "1";
        el.classList.add("reveal-init");
        el.style.setProperty("--reveal-delay", Math.min(i % 8, 7) * 55 + "ms");
        io.observe(el);
        setTimeout(function () { /* safety: never leave content hidden */
          el.classList.remove("reveal-init", "revealed");
          el.style.removeProperty("--reveal-delay");
        }, 6000);
      });
    };
    watch(document);
    if ("MutationObserver" in window) {
      new MutationObserver(function (mutations) {
        mutations.forEach(function (m) {
          m.addedNodes.forEach(function (node) {
            if (node.nodeType === 1) watch(node.parentNode || document);
          });
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) { /* animation is optional; shopping must keep working */ }
})();
