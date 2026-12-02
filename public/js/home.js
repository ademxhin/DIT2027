import { fetchJson, formatPriceCents, formatStorageGb } from './api.js';
import {
  buildProductUrl,
  createMaterialIcon,
  createProductImage,
  createStockBadge,
  syncHeaderCart,
} from './common.js';

const featuredGrid = document.getElementById('featured-grid');
const featuredLoading = document.getElementById('featured-loading');
const errorBanner = document.getElementById('home-error-banner');
const errorText = document.getElementById('home-error-text');
const retryBtn = document.getElementById('home-retry-btn');

function renderFeaturedCard(product) {
  const article = document.createElement('article');
  article.className = 'product-card';

  const topDiv = document.createElement('div');
  const productUrl = buildProductUrl(product);

  const thumbLink = document.createElement('a');
  thumbLink.href = productUrl;
  thumbLink.className = 'product-thumb-link';
  thumbLink.setAttribute('aria-label', `Προβολή ${product.shortTitle}`);
  thumbLink.appendChild(createProductImage(product.imageUrl, product.title, product.shortTitle));
  topDiv.appendChild(thumbLink);

  const metaRow = document.createElement('div');
  metaRow.className = 'product-meta-row';

  const brandSpan = document.createElement('span');
  brandSpan.className = 'product-brand';
  brandSpan.textContent = product.brand;
  metaRow.appendChild(brandSpan);
  metaRow.appendChild(createStockBadge(product));
  topDiv.appendChild(metaRow);

  const h3 = document.createElement('h3');
  h3.className = 'product-card-title';
  const titleLink = document.createElement('a');
  titleLink.href = productUrl;
  titleLink.textContent = product.title;
  h3.appendChild(titleLink);
  topDiv.appendChild(h3);

  const dl = document.createElement('dl');
  dl.className = 'product-specs-dl';

  const specs = [
    ['Επεξεργαστής', product.cpuShort, false],
    ['RAM', `${product.ramGb} GB RAM`, false],
    ['Αποθήκευση', formatStorageGb(product.storageGb), false],
    ['Κωδικός', product.sku, true],
  ];

  for (const [term, val, isMono] of specs) {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    dt.className = 'sr-only';
    dt.textContent = term;
    const dd = document.createElement('dd');
    if (isMono) dd.className = 'mono';
    dd.textContent = val;
    wrap.appendChild(dt);
    wrap.appendChild(dd);
    dl.appendChild(wrap);
  }
  topDiv.appendChild(dl);
  article.appendChild(topDiv);

  const footer = document.createElement('footer');
  footer.className = 'product-card-footer';

  const priceRow = document.createElement('div');
  priceRow.className = 'product-price-row';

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
  viewBtn.appendChild(createMaterialIcon('visibility'));
  const btnText = document.createElement('span');
  btnText.textContent = 'Προβολή χαρακτηριστικών';
  viewBtn.appendChild(btnText);
  footer.appendChild(viewBtn);

  article.appendChild(footer);
  return article;
}

async function loadFeaturedLaptops() {
  errorBanner.hidden = true;
  featuredLoading.hidden = false;
  featuredGrid.hidden = true;

  try {
    const data = await fetchJson('/api/products?featured=1');
    featuredGrid.replaceChildren();

    for (const product of data.products) {
      featuredGrid.appendChild(renderFeaturedCard(product));
    }

    featuredLoading.hidden = true;
    featuredGrid.hidden = false;
  } catch (err) {
    featuredLoading.hidden = true;
    errorText.textContent = err.message || 'Αδυναμία φόρτωσης δημοφιλών laptop.';
    errorBanner.hidden = false;
  }
}

retryBtn.addEventListener('click', loadFeaturedLaptops);

syncHeaderCart();
loadFeaturedLaptops();
