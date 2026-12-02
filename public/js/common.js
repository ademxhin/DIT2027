import { fetchJson } from './api.js';

export function isSafeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  if (rawUrl.startsWith('/')) return true;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function createMaterialIcon(name) {
  const span = document.createElement('span');
  span.className = 'material-symbols-outlined';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = name;
  return span;
}

export function createProductImage(src, alt, fallbackLabel) {
  if (!isSafeUrl(src)) {
    return createImageFallback(fallbackLabel || alt);
  }

  const img = document.createElement('img');
  img.src = src;
  img.alt = alt;
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => {
    const fallback = createImageFallback(fallbackLabel || alt);
    if (img.parentNode) {
      img.parentNode.replaceChild(fallback, img);
    }
  });
  return img;
}

function createImageFallback(labelText) {
  const box = document.createElement('div');
  box.className = 'image-fallback';
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', labelText || 'Εικόνα laptop');

  const icon = createMaterialIcon('laptop_mac');
  box.appendChild(icon);

  if (labelText) {
    const text = document.createElement('span');
    text.textContent = labelText;
    box.appendChild(text);
  }
  return box;
}

export function createStockBadge(product) {
  const badge = document.createElement('span');
  let statusClass = 'stock-badge--in';
  let iconName = 'check_circle';

  if (product.stockStatus === 'out') {
    statusClass = 'stock-badge--out';
    iconName = 'cancel';
  } else if (product.stockStatus === 'low') {
    statusClass = 'stock-badge--low';
    iconName = 'schedule';
  }

  badge.className = `stock-badge ${statusClass}`;
  badge.appendChild(createMaterialIcon(iconName));

  const label = document.createElement('span');
  label.textContent = product.stockLabel;
  badge.appendChild(label);
  return badge;
}

export function updateHeaderCartBadge(totalQty) {
  const countEl = document.getElementById('header-cart-count');
  const linkEl = document.getElementById('header-cart-link');
  const qty = Number(totalQty) || 0;

  if (countEl) {
    countEl.textContent = String(qty);
  }
  if (linkEl) {
    const word = qty === 1 ? 'προϊόν' : 'προϊόντα';
    linkEl.setAttribute('aria-label', `Καλάθι αγορών, ${qty} ${word}`);
  }
}

export async function syncHeaderCart() {
  try {
    const cart = await fetchJson('/api/cart');
    updateHeaderCartBadge(cart?.summary?.totalQty ?? 0);
    return cart;
  } catch {
    return null;
  }
}

export function buildProductUrl(product) {
  return `/product.html?id=${encodeURIComponent(String(product.id))}`;
}
