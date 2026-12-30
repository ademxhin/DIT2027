import { fetchJson, formatPriceCents } from './api.js';

export function createIcon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('icon');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `/images/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

export function createProductImage(src, alt, fallbackLabel) {
  if (!src?.startsWith('/images/')) {
    return createImageFallback(fallbackLabel || alt);
  }

  const img = document.createElement('img');
  if (src.endsWith('/laptops.svg')) {
    const variant = fallbackLabel?.split(' ')[0].toLowerCase();
    if (variant) img.dataset.series = variant;
  }
  img.src = src;
  img.alt = alt ? `Ενδεικτική εικόνα για ${alt}` : '';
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
  box.setAttribute('aria-label', labelText || 'Εικόνα προϊόντος');

  const icon = createIcon('inventory_2');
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
  badge.appendChild(createIcon(iconName));

  const label = document.createElement('span');
  label.textContent = product.stockLabel;
  badge.appendChild(label);
  return badge;
}

export function updateHeaderCartBadge(totalQty) {
  const countEl = document.getElementById('header-cart-count');
  const unitEl = document.getElementById('header-cart-unit');
  const qty = Number(totalQty) || 0;

  if (countEl) {
    countEl.textContent = String(qty);
  }
  if (unitEl) {
    const word = qty === 1 ? 'τεμάχιο' : 'τεμάχια';
    unitEl.textContent = word;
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

export function buildCategoryUrl(slug) {
  return `/products.html?category=${encodeURIComponent(slug)}`;
}

export function renderProductCard(product) {
  const article = document.createElement('article');
  article.className = 'product-card';

  const topDiv = document.createElement('div');
  const productUrl = buildProductUrl(product);

  const thumbLink = document.createElement('a');
  thumbLink.href = productUrl;
  thumbLink.className = 'product-thumb-link';
  thumbLink.setAttribute('aria-label', `Προβολή ${product.shortTitle}`);
  thumbLink.appendChild(createProductImage(product.imageUrl, '', product.shortTitle));
  topDiv.appendChild(thumbLink);

  const metaRow = document.createElement('div');
  metaRow.className = 'product-meta-row';

  const brandSpan = document.createElement('span');
  brandSpan.className = 'product-brand';
  brandSpan.textContent = product.brand;
  metaRow.appendChild(brandSpan);

  if (product.isOffer && product.originalPriceCents) {
    const offerSpan = document.createElement('span');
    offerSpan.className = 'offer-badge';
    offerSpan.textContent = 'Προσφορά';
    metaRow.appendChild(offerSpan);
  }

  metaRow.appendChild(createStockBadge(product));
  topDiv.appendChild(metaRow);

  const h3 = document.createElement('h3');
  h3.className = 'product-card-title';
  const titleLink = document.createElement('a');
  titleLink.href = productUrl;
  titleLink.textContent = product.shortTitle.split(' (')[0];
  titleLink.setAttribute('aria-label', product.shortTitle);
  h3.appendChild(titleLink);
  topDiv.appendChild(h3);

  const summary = document.createElement('p');
  summary.className = 'product-summary-text';
  summary.textContent = product.summarySpecs;
  topDiv.appendChild(summary);

  article.appendChild(topDiv);

  const footer = document.createElement('footer');
  footer.className = 'product-card-footer';

  const priceRow = document.createElement('div');
  priceRow.className = 'product-price-row';

  if (product.originalPriceCents && product.originalPriceCents > product.priceCents) {
    const oldSpan = document.createElement('del');
    oldSpan.className = 'product-price-old tabular-nums';
    oldSpan.textContent = formatPriceCents(product.originalPriceCents);
    priceRow.appendChild(oldSpan);
  }

  const priceSpan = document.createElement('span');
  priceSpan.className = 'product-price tabular-nums';
  priceSpan.textContent = formatPriceCents(product.priceCents);

  const vatSpan = document.createElement('span');
  vatSpan.className = 'product-vat-note';
  vatSpan.textContent = 'με ΦΠΑ';

  priceRow.appendChild(priceSpan);
  priceRow.appendChild(vatSpan);
  footer.appendChild(priceRow);

  const viewBtn = document.createElement('a');
  viewBtn.href = productUrl;
  viewBtn.className = 'btn btn-primary btn-full';
  viewBtn.setAttribute('aria-label', `Προβολή χαρακτηριστικών για ${product.shortTitle}`);
  const btnText = document.createElement('span');
  btnText.textContent = 'Προβολή χαρακτηριστικών';
  viewBtn.append(btnText, createIcon('arrow_forward'));
  footer.appendChild(viewBtn);

  article.appendChild(footer);
  return article;
}

export async function initCategoryDrawer() {
  const toggleBtn = document.getElementById('nav-categories-toggle');
  const drawer = document.getElementById('categories-drawer');
  const closeBtn = document.getElementById('categories-drawer-close');
  const grid = document.getElementById('categories-drawer-grid');

  if (!toggleBtn || !drawer || !grid) return null;

  const setExpanded = (open) => {
    toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    drawer.hidden = !open;
    if (open) closeBtn.focus();
  };

  toggleBtn.addEventListener('click', () => {
    const isOpen = toggleBtn.getAttribute('aria-expanded') === 'true';
    setExpanded(!isOpen);
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      setExpanded(false);
      toggleBtn.focus();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toggleBtn.getAttribute('aria-expanded') === 'true') {
      setExpanded(false);
      toggleBtn.focus();
    }
  });

  try {
    const data = await fetchJson('/api/categories');
    grid.replaceChildren();

    for (const cat of data.categories || []) {
      const card = document.createElement('div');
      card.className = 'categories-drawer-item';

      const mainLink = document.createElement('a');
      mainLink.href = buildCategoryUrl(cat.slug);
      mainLink.className = 'categories-drawer-link';
      mainLink.appendChild(createIcon(cat.icon || 'category'));
      const label = document.createElement('span');
      label.textContent = `${cat.name} (${cat.productCount})`;
      mainLink.appendChild(label);
      card.appendChild(mainLink);

      if (cat.subcategories && cat.subcategories.length > 0) {
        const subsDiv = document.createElement('div');
        subsDiv.className = 'categories-drawer-subs';
        for (const sub of cat.subcategories) {
          const subLink = document.createElement('a');
          subLink.href = buildCategoryUrl(sub.slug);
          subLink.className = 'categories-drawer-sublink';
          subLink.textContent = sub.name;
          subsDiv.appendChild(subLink);
        }
        card.appendChild(subsDiv);
      }

      grid.appendChild(card);
    }

    return data.categories || [];
  } catch {
    grid.textContent = 'Δεν ήταν δυνατή η φόρτωση. Ανανέωσε τη σελίδα ή επίλεξε όλα τα προϊόντα.';
    return [];
  }
}

// Revalidate cart counts when the browser restores a cached page via Back/Forward.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && !document.getElementById('cart-content')) syncHeaderCart();
});
