import { fetchJson, formatPriceCents, formatStorageGb } from './api.js';
import {
  createMaterialIcon,
  createProductImage,
  updateHeaderCartBadge,
} from './common.js';

const feedbackBanner = document.getElementById('cart-feedback');
const feedbackText = document.getElementById('cart-feedback-text');
const errorBanner = document.getElementById('cart-error');
const errorText = document.getElementById('cart-error-text');

const cartLoading = document.getElementById('cart-loading');
const cartContent = document.getElementById('cart-content');
const cartItemsList = document.getElementById('cart-items-list');
const emptyCartState = document.getElementById('empty-cart-state');
const emptyCartCta = document.getElementById('empty-cart-cta');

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
    // Re-sync UI with authoritative server state on failure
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

    if (!data.cart.items || data.cart.items.length === 0) {
      emptyCartCta.focus();
    }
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
  thumbLink.appendChild(createProductImage(item.imageUrl, item.shortTitle, item.shortTitle));
  infoDiv.appendChild(thumbLink);

  const textDiv = document.createElement('div');
  textDiv.className = 'cart-item-text';

  const titleLink = document.createElement('a');
  titleLink.href = productUrl;
  titleLink.className = 'cart-item-title';
  titleLink.textContent = item.shortTitle;
  textDiv.appendChild(titleLink);

  const specsP = document.createElement('p');
  specsP.className = 'cart-item-specs';
  specsP.textContent = `${item.cpuShort} · ${item.ramGb} GB RAM · ${formatStorageGb(item.storageGb)}`;
  textDiv.appendChild(specsP);

  const skuSpan = document.createElement('span');
  skuSpan.className = 'mono';
  skuSpan.textContent = item.sku;
  textDiv.appendChild(skuSpan);

  infoDiv.appendChild(textDiv);
  article.appendChild(infoDiv);

  const controlsDiv = document.createElement('div');
  controlsDiv.className = 'cart-item-controls';

  const maxAllowed = Math.min(10, Math.max(item.stockQty, 1));

  const stepper = document.createElement('div');
  stepper.setAttribute('role', 'group');
  stepper.setAttribute('aria-label', `Ποσότητα για ${item.shortTitle}`);
  stepper.className = 'qty-stepper';

  const decBtn = document.createElement('button');
  decBtn.type = 'button';
  decBtn.className = 'qty-btn qty-btn--dec';
  decBtn.setAttribute('aria-label', `Μείωση ποσότητας για ${item.shortTitle}`);
  decBtn.disabled = item.quantity <= 1;
  decBtn.appendChild(createMaterialIcon('remove'));

  const qtyInput = document.createElement('input');
  qtyInput.type = 'number';
  qtyInput.inputMode = 'numeric';
  qtyInput.min = '1';
  qtyInput.max = String(maxAllowed);
  qtyInput.value = String(item.quantity);
  qtyInput.className = 'qty-input tabular-nums';
  qtyInput.setAttribute('aria-label', `Ποσότητα για ${item.shortTitle}`);

  const incBtn = document.createElement('button');
  incBtn.type = 'button';
  incBtn.className = 'qty-btn qty-btn--inc';
  incBtn.setAttribute('aria-label', `Αύξηση ποσότητας για ${item.shortTitle}`);
  incBtn.disabled = item.quantity >= maxAllowed;
  incBtn.appendChild(createMaterialIcon('add'));

  const disableTargets = [decBtn, incBtn, qtyInput];

  decBtn.addEventListener('click', () => {
    if (item.quantity > 1) {
      updateItemQuantity(item, item.quantity - 1, disableTargets);
    }
  });

  incBtn.addEventListener('click', () => {
    updateItemQuantity(item, item.quantity + 1, disableTargets);
  });

  qtyInput.addEventListener('change', () => {
    const parsed = parseInt(qtyInput.value, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) {
      showError('Παρακαλούμε εισάγετε έγκυρη ποσότητα (1 έως 10).');
      qtyInput.value = String(item.quantity);
      return;
    }
    if (parsed !== item.quantity) {
      updateItemQuantity(item, parsed, disableTargets);
    }
  });

  stepper.appendChild(decBtn);
  stepper.appendChild(qtyInput);
  stepper.appendChild(incBtn);
  controlsDiv.appendChild(stepper);

  const totalDiv = document.createElement('div');
  totalDiv.className = 'cart-item-total tabular-nums';
  totalDiv.textContent = formatPriceCents(item.lineTotalCents);
  controlsDiv.appendChild(totalDiv);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-destructive';
  removeBtn.setAttribute('aria-label', `Αφαίρεση ${item.shortTitle} από το καλάθι`);
  removeBtn.appendChild(createMaterialIcon('delete'));
  const rmSpan = document.createElement('span');
  rmSpan.textContent = 'Αφαίρεση';
  removeBtn.appendChild(rmSpan);
  removeBtn.addEventListener('click', () => removeItem(item, removeBtn));
  controlsDiv.appendChild(removeBtn);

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

  cartLoading.hidden = true;

  if (items.length === 0) {
    cartContent.hidden = true;
    emptyCartState.hidden = false;
    cartItemsList.replaceChildren();
    return;
  }

  emptyCartState.hidden = true;
  cartContent.hidden = false;
  cartItemsList.replaceChildren();

  for (const item of items) {
    cartItemsList.appendChild(createCartItemCard(item));
  }
}

async function loadCart(showLoading = true) {
  if (showLoading) {
    cartLoading.hidden = false;
    cartContent.hidden = true;
    emptyCartState.hidden = true;
  }

  try {
    const cart = await fetchJson('/api/cart');
    renderCart(cart);
  } catch (err) {
    cartLoading.hidden = true;
    showError(err.message || 'Αδυναμία φόρτωσης καλαθιού αγορών.');
  }
}

loadCart(true);
