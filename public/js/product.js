import { fetchJson, formatPriceCents } from './api.js';
import {
  buildCategoryUrl,
  createMaterialIcon,
  createProductImage,
  createStockBadge,
  initCategoryDrawer,
  syncHeaderCart,
  updateHeaderCartBadge,
} from './common.js';

const breadcrumbNav = document.getElementById('pdp-breadcrumb');
const backLink = document.getElementById('pdp-back-link');
const loadingEl = document.getElementById('pdp-loading');
const errorBanner = document.getElementById('pdp-error');
const errorText = document.getElementById('pdp-error-text');
const feedbackBanner = document.getElementById('pdp-feedback');
const feedbackText = document.getElementById('pdp-feedback-text');
const contentEl = document.getElementById('pdp-content');

const mainImageBox = document.getElementById('pdp-main-image-box');
const thumbsGrid = document.getElementById('pdp-thumbs-grid');
const brandEl = document.getElementById('pdp-brand');
const skuEl = document.getElementById('pdp-sku');
const titleEl = document.getElementById('product-title');
const descEl = document.getElementById('pdp-description');
const stockBadgeEl = document.getElementById('pdp-stock-badge');
const shippingEl = document.getElementById('pdp-shipping');
const highlightsEl = document.getElementById('pdp-highlights');
const oldPriceEl = document.getElementById('pdp-old-price');
const priceEl = document.getElementById('pdp-price');
const specsTbody = document.getElementById('pdp-specs-tbody');

const qtyInput = document.getElementById('pdp-qty-input');
const qtyDecBtn = document.getElementById('qty-dec');
const qtyIncBtn = document.getElementById('qty-inc');
const addBtn = document.getElementById('pdp-add-btn');

let currentProduct = null;

function clampQty(raw) {
  const maxAllowed = currentProduct ? Math.min(10, Math.max(1, currentProduct.stockQty)) : 10;
  const num = Number.parseInt(String(raw), 10);
  if (Number.isNaN(num) || num < 1) return 1;
  return Math.min(maxAllowed, num);
}

function updateQtyControls() {
  const val = clampQty(qtyInput.value);
  qtyInput.value = String(val);
  const maxAllowed = currentProduct ? Math.min(10, Math.max(1, currentProduct.stockQty)) : 10;
  qtyDecBtn.disabled = val <= 1;
  qtyIncBtn.disabled = val >= maxAllowed;
}

function renderBreadcrumb(product) {
  breadcrumbNav.replaceChildren();

  const addLink = (href, label) => {
    const a = document.createElement('a');
    a.href = href;
    a.textContent = label;
    breadcrumbNav.appendChild(a);
    const sep = document.createElement('span');
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '/';
    breadcrumbNav.appendChild(sep);
  };

  addLink('/index.html', 'Αρχική');
  if (product.parentCategorySlug) {
    addLink(buildCategoryUrl(product.parentCategorySlug), product.parentCategoryName);
  }
  addLink(buildCategoryUrl(product.categorySlug), product.categoryName);

  const cur = document.createElement('span');
  cur.className = 'breadcrumb-current';
  cur.setAttribute('aria-current', 'page');
  cur.textContent = product.shortTitle;
  breadcrumbNav.appendChild(cur);

  if (backLink) {
    backLink.href = buildCategoryUrl(product.categorySlug);
    const span = backLink.querySelector('span:last-child');
    if (span) span.textContent = `Επιστροφή σε ${product.categoryName}`;
  }
}

function renderProduct(product) {
  currentProduct = product;
  document.title = `${product.shortTitle} — e-shop.gr`;
  renderBreadcrumb(product);

  mainImageBox.replaceChildren(
    createProductImage(product.imageUrl, product.title, product.shortTitle)
  );
  thumbsGrid.replaceChildren();

  brandEl.textContent = product.brand;
  skuEl.textContent = `Κωδικός: ${product.sku}`;
  titleEl.textContent = product.fullTitle || product.title;
  if (descEl) descEl.textContent = product.description || '';

  const badge = createStockBadge(product);
  stockBadgeEl.replaceWith(badge);
  badge.id = 'pdp-stock-badge';

  shippingEl.textContent =
    product.stockStatus === 'out'
      ? 'Προσωρινά μη διαθέσιμο'
      : 'Δωρεάν αποστολή • Παράδοση σε 1–3 εργάσιμες ημέρες';

  highlightsEl.replaceChildren();
  const entries = Object.entries(product.specs || {});
  for (const [k, v] of entries.slice(0, 4)) {
    const li = document.createElement('li');
    li.textContent = `${k}: ${v}`;
    highlightsEl.appendChild(li);
  }

  if (product.originalPriceCents && product.originalPriceCents > product.priceCents) {
    oldPriceEl.textContent = formatPriceCents(product.originalPriceCents);
    oldPriceEl.hidden = false;
  } else {
    oldPriceEl.hidden = true;
  }
  priceEl.textContent = formatPriceCents(product.priceCents);

  specsTbody.replaceChildren();
  for (const [specKey, specVal] of entries) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = specKey;
    const td = document.createElement('td');
    td.textContent = String(specVal);
    tr.appendChild(th);
    tr.appendChild(td);
    specsTbody.appendChild(tr);
  }

  if (product.stockQty <= 0) {
    addBtn.disabled = true;
    qtyInput.disabled = true;
    qtyDecBtn.disabled = true;
    qtyIncBtn.disabled = true;
  } else {
    addBtn.disabled = false;
    qtyInput.disabled = false;
    updateQtyControls();
  }
}

async function addToCart() {
  if (!currentProduct) return;
  feedbackBanner.hidden = true;
  errorBanner.hidden = true;
  addBtn.disabled = true;

  const quantity = clampQty(qtyInput.value);

  try {
    const data = await fetchJson('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({
        productId: currentProduct.id,
        quantity,
      }),
    });
    updateHeaderCartBadge(data.cart?.summary?.totalQty ?? 0);
    feedbackText.textContent = data.message || 'Το προϊόν προστέθηκε στο καλάθι.';
    feedbackBanner.hidden = false;
  } catch (err) {
    errorText.textContent = err.message || 'Αδυναμία προσθήκης στο καλάθι.';
    errorBanner.hidden = false;
  } finally {
    addBtn.disabled = currentProduct.stockQty <= 0;
  }
}

qtyDecBtn.addEventListener('click', () => {
  qtyInput.value = String(clampQty(Number(qtyInput.value) - 1));
  updateQtyControls();
});

qtyIncBtn.addEventListener('click', () => {
  qtyInput.value = String(clampQty(Number(qtyInput.value) + 1));
  updateQtyControls();
});

qtyInput.addEventListener('change', updateQtyControls);
addBtn.addEventListener('click', addToCart);

async function init() {
  syncHeaderCart();
  initCategoryDrawer();

  const params = new URLSearchParams(window.location.search);
  const id = (params.get('id') || '').trim();
  if (!id) {
    loadingEl.hidden = true;
    errorText.textContent = 'Δεν επιλέχθηκε προϊόν.';
    errorBanner.hidden = false;
    return;
  }

  try {
    const data = await fetchJson(`/api/products/${encodeURIComponent(id)}`);
    renderProduct(data.product);
    loadingEl.hidden = true;
    contentEl.hidden = false;
  } catch (err) {
    loadingEl.hidden = true;
    errorText.textContent = err.message || 'Το ζητούμενο προϊόν δεν βρέθηκε.';
    errorBanner.hidden = false;
  }
}

init();
