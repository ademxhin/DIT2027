import { fetchJson, formatPriceCents, formatStorageGb } from './api.js';
import {
  createMaterialIcon,
  createProductImage,
  createStockBadge,
  syncHeaderCart,
  updateHeaderCartBadge,
} from './common.js';

const breadcrumbTitle = document.getElementById('pdp-breadcrumb-title');
const feedbackBanner = document.getElementById('pdp-feedback');
const feedbackText = document.getElementById('pdp-feedback-text');
const errorBanner = document.getElementById('pdp-error');
const errorText = document.getElementById('pdp-error-text');
const loadingBox = document.getElementById('pdp-loading');
const contentWrap = document.getElementById('pdp-content');

const mainImageBox = document.getElementById('pdp-main-image-box');
const thumbsGrid = document.getElementById('pdp-thumbs-grid');
const brandEl = document.getElementById('pdp-brand');
const skuEl = document.getElementById('pdp-sku');
const titleEl = document.getElementById('product-title');
const stockBadgePlaceholder = document.getElementById('pdp-stock-badge');
const shippingEl = document.getElementById('pdp-shipping');
const highlightsList = document.getElementById('pdp-highlights');
const priceEl = document.getElementById('pdp-price');

const qtyDecBtn = document.getElementById('qty-dec');
const qtyIncBtn = document.getElementById('qty-inc');
const qtyInput = document.getElementById('pdp-qty-input');
const addBtn = document.getElementById('pdp-add-btn');
const addLabel = document.getElementById('pdp-add-label');

const specsCaption = document.getElementById('pdp-specs-caption');
const specsTbody = document.getElementById('pdp-specs-tbody');

let currentProduct = null;

function getProductIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('id') || params.get('sku') || '1';
}

function getMaxSelectableQty() {
  if (!currentProduct) return 1;
  if (currentProduct.stockQty <= 0) return 1;
  return Math.min(10, currentProduct.stockQty);
}

function syncQuantityControls() {
  const maxQty = getMaxSelectableQty();
  let val = parseInt(qtyInput.value, 10);
  if (Number.isNaN(val) || val < 1) val = 1;
  if (val > maxQty) val = maxQty;

  qtyInput.max = String(maxQty);
  qtyInput.value = String(val);

  const isOut = !currentProduct || currentProduct.stockQty <= 0;
  qtyInput.disabled = isOut;
  qtyDecBtn.disabled = isOut || val <= 1;
  qtyIncBtn.disabled = isOut || val >= maxQty;
}

function renderMainImage(galleryItem) {
  mainImageBox.replaceChildren(
    createProductImage(galleryItem.src, galleryItem.alt, currentProduct.shortTitle)
  );
}

function renderGallery(product) {
  const gallery =
    Array.isArray(product.gallery) && product.gallery.length > 0
      ? product.gallery
      : [
          {
            src: product.imageUrl,
            alt: `${product.shortTitle} — κύρια όψη`,
            thumbAlt: 'Όψη 1',
          },
        ];

  renderMainImage(gallery[0]);
  thumbsGrid.replaceChildren();

  gallery.forEach((item, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pdp-thumb-btn';
    btn.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
    btn.setAttribute('aria-label', item.alt || item.thumbAlt);
    btn.appendChild(createProductImage(item.src, item.thumbAlt || `Όψη ${index + 1}`, item.thumbAlt));

    btn.addEventListener('click', () => {
      renderMainImage(item);
      for (const other of thumbsGrid.querySelectorAll('.pdp-thumb-btn')) {
        other.setAttribute('aria-pressed', 'false');
      }
      btn.setAttribute('aria-pressed', 'true');
    });

    thumbsGrid.appendChild(btn);
  });
}

function renderProduct(product) {
  currentProduct = product;
  document.title = `${product.shortTitle} — Λεπτομέρειες — e-shop.gr`;
  breadcrumbTitle.textContent = product.shortTitle;

  renderGallery(product);

  brandEl.textContent = product.brand;
  skuEl.textContent = `Κωδικός: ${product.sku}`;
  titleEl.textContent = product.fullTitle;

  const freshBadge = createStockBadge(product);
  freshBadge.id = 'pdp-stock-badge';
  stockBadgePlaceholder.replaceWith(freshBadge);

  shippingEl.textContent = product.shippingLabel;

  highlightsList.replaceChildren();
  const highlights = [
    ['memory', product.cpuShort],
    ['straighten', product.ramFull],
    ['hard_drive', formatStorageGb(product.storageGb)],
    ['desktop_windows', product.displayShort],
  ];
  for (const [iconName, text] of highlights) {
    const li = document.createElement('li');
    li.className = 'pdp-highlight-item';
    li.appendChild(createMaterialIcon(iconName));
    const span = document.createElement('span');
    span.textContent = text;
    li.appendChild(span);
    highlightsList.appendChild(li);
  }

  priceEl.textContent = formatPriceCents(product.priceCents);

  if (product.stockQty <= 0) {
    addBtn.disabled = true;
    addLabel.textContent = 'Προσωρινά εξαντλημένο';
  } else {
    addBtn.disabled = false;
    addLabel.textContent = 'Προσθήκη στο καλάθι';
  }
  syncQuantityControls();

  specsCaption.textContent = `Πλήρεις τεχνικές προδιαγραφές για ${product.shortTitle}`;
  specsTbody.replaceChildren();

  const specRows = [
    ['Κατασκευαστής', product.brand, false],
    ['Επεξεργαστής', product.cpuFull, false],
    ['Μνήμη RAM', product.ramFull, true],
    ['Αποθήκευση', product.storageFull, true],
    ['Οθόνη', product.displayFull, false],
    ['Κάρτα Γραφικών', product.gpu, false],
    ['Συνδεσιμότητα', product.connectivity, false],
    ['Βάρος & Εγγύηση', product.weightWarranty, true],
  ];

  for (const [label, value, isTabular] of specRows) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = label;
    const td = document.createElement('td');
    if (isTabular) td.className = 'tabular-nums';
    td.textContent = value;
    tr.appendChild(th);
    tr.appendChild(td);
    specsTbody.appendChild(tr);
  }
}

qtyDecBtn.addEventListener('click', () => {
  const current = parseInt(qtyInput.value, 10) || 1;
  qtyInput.value = String(current - 1);
  syncQuantityControls();
});

qtyIncBtn.addEventListener('click', () => {
  const current = parseInt(qtyInput.value, 10) || 1;
  qtyInput.value = String(current + 1);
  syncQuantityControls();
});

qtyInput.addEventListener('change', syncQuantityControls);

addBtn.addEventListener('click', async () => {
  if (!currentProduct) return;

  errorBanner.hidden = true;
  feedbackBanner.hidden = true;

  const rawQty = parseInt(qtyInput.value, 10);
  if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 10) {
    errorText.textContent = 'Παρακαλούμε εισάγετε έγκυρη ποσότητα (1 έως 10).';
    errorBanner.hidden = false;
    return;
  }

  addBtn.disabled = true;
  try {
    const result = await fetchJson('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({
        productId: currentProduct.id,
        quantity: rawQty,
      }),
    });

    updateHeaderCartBadge(result?.cart?.summary?.totalQty ?? 0);
    feedbackText.textContent =
      result.message || `Το «${currentProduct.shortTitle}» προστέθηκε στο καλάθι σας.`;
    feedbackBanner.hidden = false;
  } catch (err) {
    errorText.textContent = err.message || 'Αδυναμία προσθήκης προϊόντος στο καλάθι.';
    errorBanner.hidden = false;
  } finally {
    addBtn.disabled = currentProduct.stockQty <= 0;
  }
});

async function loadProduct() {
  loadingBox.hidden = false;
  contentWrap.hidden = true;
  errorBanner.hidden = true;

  const id = getProductIdFromUrl();
  try {
    const data = await fetchJson(`/api/products/${encodeURIComponent(id)}`);
    renderProduct(data.product);
    loadingBox.hidden = true;
    contentWrap.hidden = false;
  } catch (err) {
    loadingBox.hidden = true;
    breadcrumbTitle.textContent = 'Μη διαθέσιμο';
    errorText.textContent = err.message || 'Το ζητούμενο laptop δεν βρέθηκε.';
    errorBanner.hidden = false;
  }
}

syncHeaderCart();
loadProduct();
