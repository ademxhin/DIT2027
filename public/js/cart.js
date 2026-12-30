import { fetchJson, formatPriceCents } from './api.js';
import {
  createMaterialIcon,
  createProductImage,
  initCategoryDrawer,
  updateHeaderCartBadge,
} from './common.js';

const feedbackBanner = document.getElementById('cart-feedback');
const feedbackText = document.getElementById('cart-feedback-text');
const errorBanner = document.getElementById('cart-error');
const errorText = document.getElementById('cart-error-text');

const cartLoading = document.getElementById('cart-loading');
const cartContent = document.getElementById('cart-content');
const cartItemsList = document.getElementById('cart-items-list');
const emptyCartState = document.getElementById('cart-empty');

const summaryCount = document.getElementById('summary-count');
const summarySubtotal = document.getElementById('summary-subtotal');
const summaryTotal = document.getElementById('summary-total');

function showStatus(msg) {
  errorBanner.hidden = true;
  feedbackText.textContent = msg;
  feedbackBanner.hidden = false;
}

function showError(msg) {
  feedbackBanner.hidden = true;
  errorText.textContent = msg;
  errorBanner.hidden = false;
}

async function updateItemQuantity(item, nextQuantity, disableTargets) {
  errorBanner.hidden = true;
  for (const el of disableTargets) el.disabled = true;

  try {
    const data = await fetchJson(`/api/cart/items/${encodeURIComponent(String(item.id))}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: nextQuantity }),
    });
    renderCart(data.cart);
    showStatus(data.message || `Η ποσότητα για «${item.shortTitle}» ενημερώθηκε σε ${nextQuantity}.`);
  } catch (err) {
    showError(err.message || 'Αδυναμία ενημέρωσης ποσότητας.');
    await loadCart(false);
  }
}

async function removeItem(item, removeBtn) {
  errorBanner.hidden = true;
  removeBtn.disabled = true;

  try {
    const data = await fetchJson(`/api/cart/items/${encodeURIComponent(String(item.id))}`, {
      method: 'DELETE',
    });
    renderCart(data.cart);
    showStatus(data.message || `Το «${item.shortTitle}» αφαιρέθηκε από το καλάθι.`);
  } catch (err) {
    removeBtn.disabled = false;
    showError(err.message || 'Αδυναμία αφαίρεσης προϊόντος από το καλάθι.');
  }
}

function createCartItemCard(item) {
  const article = document.createElement('article');
  article.className = 'cart-item-card';

  const infoDiv = document.createElement('div');
  infoDiv.className = 'cart-item-info';

  const productUrl = `/product.html?id=${encodeURIComponent(String(item.productId))}`;

  const thumbLink = document.createElement('a');
  thumbLink.href = productUrl;
  thumbLink.className = 'cart-item-thumb';
  thumbLink.setAttribute('aria-label', `Προβολή ${item.shortTitle}`);
  thumbLink.appendChild(createProductImage(item.imageUrl, item.title, item.shortTitle));
  infoDiv.appendChild(thumbLink);

  const detailsDiv = document.createElement('div');
  detailsDiv.className = 'cart-item-details';

  const catSpan = document.createElement('span');
  catSpan.className = 'product-category-label';
  catSpan.textContent = item.categoryName;
  detailsDiv.appendChild(catSpan);

  const titleHeading = document.createElement('h2');
  titleHeading.className = 'cart-item-title';
  const titleLink = document.createElement('a');
  titleLink.href = productUrl;
  titleLink.textContent = item.title;
  titleHeading.appendChild(titleLink);
  detailsDiv.appendChild(titleHeading);

  const specsP = document.createElement('p');
  specsP.className = 'cart-item-specs';
  specsP.textContent = item.summarySpecs;
  detailsDiv.appendChild(specsP);

  const unitPriceP = document.createElement('p');
  unitPriceP.className = 'cart-item-unit-price tabular-nums';
  unitPriceP.textContent = `Τιμή μονάδας: ${formatPriceCents(item.unitPriceCents)}`;
  detailsDiv.appendChild(unitPriceP);

  infoDiv.appendChild(detailsDiv);
  article.appendChild(infoDiv);

  const controlsDiv = document.createElement('div');
  controlsDiv.className = 'cart-item-controls';

  const stepper = document.createElement('div');
  stepper.className = 'qty-stepper';
  stepper.setAttribute('role', 'group');
  stepper.setAttribute('aria-label', `Ποσότητα για ${item.shortTitle}`);

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.className = 'qty-btn qty-btn--dec';
  decBtn.setAttribute('aria-label', `Μείωση ποσότητας για ${item.shortTitle}`);
  decBtn.disabled = item.quantity <= 1;
  decBtn.appendChild(createMaterialIcon('remove'));

  const qtyVal = document.createElement('span');
  qtyVal.className = 'qty-input tabular-nums';
  qtyVal.style.display = 'inline-flex';
  qtyVal.style.alignItems = 'center';
  qtyVal.style.justifyContent = 'center';
  qtyVal.textContent = String(item.quantity);

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.className = 'qty-btn qty-btn--inc';
  incBtn.setAttribute('aria-label', `Αύξηση ποσότητας για ${item.shortTitle}`);
  incBtn.disabled = item.quantity >= Math.min(10, item.stockQty);
  incBtn.appendChild(createMaterialIcon('add'));

  stepper.appendChild(decBtn);
  stepper.appendChild(qtyVal);
  stepper.appendChild(incBtn);
  controlsDiv.appendChild(stepper);

  const lineTotalEl = document.createElement('p');
  lineTotalEl.className = 'cart-line-total tabular-nums';
  lineTotalEl.textContent = formatPriceCents(item.lineTotalCents);
  controlsDiv.appendChild(lineTotalEl);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-danger-outline';
  removeBtn.setAttribute('aria-label', `Αφαίρεση ${item.shortTitle} από το καλάθι`);
  removeBtn.appendChild(createMaterialIcon('delete'));
  const removeLabel = document.createElement('span');
  removeLabel.textContent = 'Αφαίρεση';
  removeBtn.appendChild(removeLabel);
  controlsDiv.appendChild(removeBtn);

  decBtn.addEventListener('click', () => {
    updateItemQuantity(item, item.quantity - 1, [decBtn, incBtn, removeBtn]);
  });
  incBtn.addEventListener('click', () => {
    updateItemQuantity(item, item.quantity + 1, [decBtn, incBtn, removeBtn]);
  });
  removeBtn.addEventListener('click', () => {
    removeItem(item, removeBtn);
  });

  article.appendChild(controlsDiv);
  return article;
}

function renderCart(cart) {
  const items = cart?.items || [];
  const summary = cart?.summary || { totalQty: 0, subtotalCents: 0, totalCents: 0 };

  updateHeaderCartBadge(summary.totalQty);
  summaryCount.textContent = String(summary.totalQty);
  summarySubtotal.textContent = formatPriceCents(summary.subtotalCents);
  summaryTotal.textContent = formatPriceCents(summary.totalCents);

  cartItemsList.replaceChildren();

  if (items.length === 0) {
    cartContent.hidden = true;
    emptyCartState.hidden = false;
  } else {
    for (const item of items) {
      cartItemsList.appendChild(createCartItemCard(item));
    }
    emptyCartState.hidden = true;
    cartContent.hidden = false;
  }
}

async function loadCart(showLoader = true) {
  if (showLoader) {
    cartLoading.hidden = false;
    cartContent.hidden = true;
    emptyCartState.hidden = true;
  }

  try {
    const cart = await fetchJson('/api/cart');
    cartLoading.hidden = true;
    renderCart(cart);
  } catch (err) {
    cartLoading.hidden = true;
    showError(err.message || 'Αδυναμία φόρτωσης καλαθιού αγορών.');
  }
}

initCategoryDrawer();
loadCart();
