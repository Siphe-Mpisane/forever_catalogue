"use strict";

/* =====================================================================
   PRODUCT DATA - SUPABASE
   Products live in the Supabase "Products" table:
     product_id, name, description, price, category_id, image_url, quantity
   Category names come from the related "Category" table (category_id -> name).
   Images use the signed Storage URL stored in Products.image_url.
   The complete URL (including the ?token= query parameter) is passed
   directly to img.src without any modification.
   ===================================================================== */

const SUPABASE_CONFIG = window.FOREVER_SUPABASE_CONFIG || {};
const db = (window.supabase && SUPABASE_CONFIG.url && SUPABASE_CONFIG.publishableKey)
  ? window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.publishableKey)
  : null;

let PRODUCTS = [];

const ICONS = {
  shield: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  digestion: '<path d="M10 3v5c0 2 5 1 6 4s-1 8-6 8-6-3-6-5"/><path d="M14 3v4c3 0 6 3 6 6"/>',
  energy: '<path d="M13 2L5 13h6l-1 9 9-12h-6z"/>',
  drop: '<path d="M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z"/>',
  heart: '<path d="M12 20S4 15 4 9a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z"/>',
  brain: '<path d="M12 5a3 3 0 00-6 1 3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 2zM12 5a3 3 0 016 1 3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-6 2z"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/>',
  leaf: '<path d="M5 19C5 9 11 4 20 4c0 10-6 16-15 15z"/><path d="M5 19l9-9"/>'
};

const $ = (selector) => document.querySelector(selector);
const state = { query: "", category: "All Products" };

const formatPrice = (value) =>
  "R " + new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(value).replace(/,/g, "\u00a0");

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* Prices are stored as numbers or numeric strings; anything else degrades politely. */
const priceLabel = (p) => {
  const value = Number(p.price);
  return Number.isFinite(value) ? formatPrice(value) : "Price unavailable";
};

/* quantity is optional: absent means "say nothing", zero means out of stock. */
const availabilityLabel = (p) => {
  if (p.quantity === null || p.quantity === undefined || p.quantity === "") return "";
  const value = Number(p.quantity);
  if (Number.isFinite(value)) return value > 0 ? "In stock" : "Currently out of stock";
  return String(p.quantity);
};

/* Renders the fallback tile used whenever an image is missing or fails to load. */
function imageFallback(alt) {
  const fallback = document.createElement("span");
  fallback.className = "img-fallback";
  fallback.setAttribute("role", "img");
  fallback.setAttribute("aria-label", alt + " (image unavailable)");
  fallback.textContent = "Image unavailable";
  return fallback;
}

/* Creates an image from the Supabase Storage URL stored in image_url. */
function createImage(file, alt, lazy = true) {
  if (!file) return imageFallback(alt);
  const img = document.createElement("img");
  img.alt = alt;
  if (lazy) img.loading = "lazy";
  img.addEventListener("error", () => img.replaceWith(imageFallback(alt)), { once: true });
  img.src = file;
  return img;
}

/* ---------- Supabase loading ---------- */
async function fetchProducts() {
  if (!db) throw new Error("missing-client");
  const { data, error } = await db
    .from("Products")
    .select("product_id,name,description,price,image_url,quantity,Category(name)");
  if (error) throw error;
  return (data || []).map((row) => ({
    id: row.product_id === null || row.product_id === undefined ? row.name : row.product_id,
    name: row.name || "Unnamed product",
    category: (row.Category && row.Category.name) || "Uncategorised",
    description: row.description || "",
    price: row.price,
    quantity: row.quantity,
    image: row.image_url || ""
  })).filter((p) => p.id !== null && p.id !== undefined)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

function setStatus(message, retry = false) {
  const status = $("#status");
  status.hidden = !message;
  status.replaceChildren();
  if (message) {
    status.append(message);
    if (retry) {
      status.append(" ");
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.retry = "";
      button.textContent = "Try again";
      status.append(button);
    }
  }
}

async function loadCatalogue() {
  setStatus("Loading products\u2026");
  try {
    PRODUCTS = await fetchProducts();
  } catch (err) {
    console.error("Supabase products could not be loaded:", err);
    setStatus("Sorry, the product catalogue could not be loaded right now. Please try again shortly.", true);
    PRODUCTS = [];
  }
  renderHero();
  renderFilters();
  renderGrid();
  if (PRODUCTS.length) setStatus(null);
  else if ($("#status").hidden === false && !$("#status").querySelector("[data-retry]")) {
    setStatus("No products are available yet. Please check back soon.");
  }
  route();
}

/* ---------- Catalogue ---------- */
function renderFilters() {
  const categories = ["All Products", ...new Set(PRODUCTS.map((p) => p.category).filter(Boolean))];
  $("#filters").replaceChildren(...categories.map((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = category;
    button.setAttribute("aria-pressed", String(category === state.category));
    button.addEventListener("click", () => {
      state.category = category;
      renderFilters();
      renderGrid();
    });
    return button;
  }));
}

function renderGrid() {
  const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = PRODUCTS.filter((p) => {
    const text = `${p.name} ${p.category} ${p.description}`.toLowerCase();
    return (state.category === "All Products" || p.category === state.category) &&
      words.every((word) => text.includes(word));
  });

  $("#grid").replaceChildren(...matches.map((p) => {
    const card = document.createElement("a");
    card.className = "card";
    card.href = "#product/" + encodeURIComponent(p.id);
    card.innerHTML = `
      <div class="card-media"></div>
      <div class="card-body">
        <span class="card-category">${escapeHtml(p.category)}</span>
        <h3>${escapeHtml(p.name)}</h3>
        <div class="card-foot">
          <span><span class="price">${priceLabel(p)}</span></span>
          <span class="arrow" aria-hidden="true">&rsaquo;</span>
        </div>
      </div>`;
    card.querySelector(".card-media").append(createImage(p.image, p.name));
    return card;
  }));

  $("#empty").hidden = matches.length > 0 || !PRODUCTS.length;
  $("#result-count").textContent = `${matches.length} products shown`;
}

/* ---------- Product details ---------- */
function renderDetail(p) {
  const view = $("#detail-view");
  const availability = availabilityLabel(p);
  view.innerHTML = `
    <a class="back" href="#products">&larr; Back to Products</a>
    <div class="detail-grid">
      <div>
        <div class="detail-media">
          <div id="main-image"></div>
          <button type="button" class="zoom-btn" aria-label="Enlarge image">&#10530;</button>
        </div>
        <div class="thumbs"></div>
      </div>
      <div>
        <span class="pill">${escapeHtml(p.category)}</span>
        <h1>${escapeHtml(p.name)}</h1>
        <p class="detail-price">${priceLabel(p)}</p>
        ${availability ? `<p class="size">${escapeHtml(availability)}</p>` : ""}
        <hr>
        ${p.description ? `
        <h2 class="supports">Product information</h2>
        <p>${escapeHtml(p.description)}</p>` : "<p class='small'>No product description is available yet.</p>"}
        ${Array.isArray(p.benefits) && p.benefits.length ? `
        <h2 class="supports">Promotes and supports</h2>
        <ul class="benefits">
          ${p.benefits.map((b) => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[b.icon] || ICONS.leaf}</svg>${escapeHtml(b.text)}</li>`).join("")}
        </ul>` : ""}
      </div>
    </div>`;

  const holder = view.querySelector("#main-image");
  holder.replaceChildren(createImage(p.image, p.name, false));

  view.querySelector(".zoom-btn").addEventListener("click", () => {
    const current = holder.querySelector("img");
    if (!current) return;
    $("#zoom-img").src = current.src;
    $("#zoom-img").alt = p.name;
    $("#zoom").showModal();
  });
}

/* ---------- Navigation ---------- */
function setActiveNav(name) {
  document.querySelectorAll("[data-nav]").forEach((link) => {
    if (link.dataset.nav === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function closeMenu() {
  $("#nav").classList.remove("open");
  $(".nav-toggle").setAttribute("aria-expanded", "false");
}

let catalogueScroll = 0;

function route() {
  const hash = location.hash.slice(1) || "home";
  const isProduct = hash.startsWith("product/");
  const product = isProduct ? PRODUCTS.find((p) => "product/" + encodeURIComponent(p.id) === hash || "product/" + p.id === hash) : null;
  const leavingDetail = !$("#detail-view").hidden;

  closeMenu();
  if ($("#zoom").open) $("#zoom").close();
  $("#catalogue-view").hidden = Boolean(product);
  $("#detail-view").hidden = !product;

  if (product) {
    renderDetail(product);
    document.title = `${product.name} | Forever Living Products`;
    setActiveNav("products");
    window.scrollTo({ top: 0, behavior: "instant" });
    $("#main").focus({ preventScroll: true });
    return;
  }

  document.title = "Forever Living Products | Catalogue";
  const section = isProduct ? "products" : hash;
  setActiveNav(section);
  if (leavingDetail && section === "products" && catalogueScroll) {
    window.scrollTo({ top: catalogueScroll, behavior: "instant" });
  } else if (section === "home") {
    window.scrollTo({ top: 0 });
  } else {
    document.getElementById(section)?.scrollIntoView();
  }
}

/* ---------- Hero ---------- */
function renderHero() {
  $("#hero-images").replaceChildren(...PRODUCTS.slice(0, 3).map((p) => createImage(p.image, "", false)));
}

/* ---------- Start ---------- */
$("#grid").addEventListener("click", (event) => {
  if (event.target.closest(".card")) catalogueScroll = window.scrollY;
});

$("#search").addEventListener("input", (event) => {
  state.query = event.target.value;
  renderGrid();
  if (!$("#detail-view").hidden) {
    location.hash = "products";
  } else if (state.query) {
    $("#products").scrollIntoView();
  }
});
$(".search").addEventListener("submit", (event) => {
  event.preventDefault();
  $("#products").scrollIntoView();
});

$("#reset").addEventListener("click", () => {
  state.query = "";
  state.category = "All Products";
  $("#search").value = "";
  renderFilters();
  renderGrid();
});

$("#status").addEventListener("click", (event) => {
  if (event.target.closest("[data-retry]")) loadCatalogue();
});

$(".nav-toggle").addEventListener("click", () => {
  const open = $("#nav").classList.toggle("open");
  $(".nav-toggle").setAttribute("aria-expanded", String(open));
});
$("#nav").addEventListener("click", closeMenu);
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeMenu(); });

window.addEventListener("hashchange", route);
route();
loadCatalogue();
