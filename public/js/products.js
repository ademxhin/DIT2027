import { fetchJson, formatPriceCents, formatStorageGb } from './api.js';
import {
  buildProductUrl,
  createMaterialIcon,
  createProductImage,
  createStockBadge,
  syncHeaderCart,
  updateHeaderCartBadge,
} from './common.js';

const CATEGORY_LABELS = {
  business: 'Επαγγελματικά',
  ultrabook: 'Ultrabook',
  student: 'Φοιτητικά',
};

const searchForm = document.getElementById('header-search-form');
const searchInput = document.getElementById('header-search-input');
const breadcrumbCategory = document.getElementById('breadcrumb-category');
const catalogHeading = document.getElementById('catalog-heading');

const feedbackBanner = document.getElementById('catalog-feedback');
const feedbackText = document.getElementById('catalog-feedback-text');
const errorBanner = document.getElementById('catalog-error');
const errorText = document.getElementById('catalog-error-text');

const resultsCountEl = document.getElementById('results-count');
const mobileResultsCountEl = document.getElementById('mobile-results-count');
const sortSelect = document.getElementById('sort-select');
const mobileSortSelect = document.getElementById('mobile-sort-select');

const activeFiltersBar = document.getElementById('active-filters-bar');
const activeFiltersList = document.getElementById('active-filters-list');
const catalogLoading = document.getElementById('catalog-loading');
const productGrid = document.getElementById('product-grid');
const emptyResults = document.getElementById('empty-results');

const priceMinInput = document.getElementById('price-min');
const priceMaxInput = document.getElementById('price-max');
const priceErrorEl = document.getElementById('price-error');
const priceErrorText = document.getElementById('price-error-text');

const mPriceMinInput = document.getElementById('m-price-min');
const mPriceMaxInput = document.getElementById('m-price-max');
const mPriceErrorEl = document.getElementById('m-price-error');
const mPriceErrorText = document.getElementById('m-price-error-text');

const toggleFiltersBtn = document.getElementById('toggle-filters-btn');
const toggleFiltersLabel = document.getElementById('toggle-filters-label');
const mobileFiltersPanel = document.getElementById('mobile-filters-panel');

const state = {
  q: '',
  category: '',
  brands: [],
  rams: [],
  storages: [],
  minPrice: '',
  maxPrice: '',
  sort: 'featured',
};

function parseListParam(params, key) {
  const values = params.getAll(key);
  return values
    .flatMap((v) => v.split(','))
    .map((s) => s.trim())
    .filter(Boolean);
}

function hydrateStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  state.q = (params.get('q') || '').trim();
  const rawCat = (params.get('category') || params.get('cat') || '').trim().toLowerCase();
  state.category = CATEGORY_LABELS[rawCat] ? rawCat : '';
  state.brands = parseListParam(params, 'brand');
  state.rams = parseListParam(params, 'ram');
  state.storages = parseListParam(params, 'storage');
  state.minPrice = (params.get('minPrice') || '').trim();
  state.maxPrice = (params.get('maxPrice') || '').trim();
  const sortParam = params.get('sort') || 'featured';
  state.sort = ['featured', 'price-asc', 'price-desc'].includes(sortParam) ? sortParam : 'featured';
}

function syncInputsFromState() {
  searchInput.value = state.q;
  sortSelect.value = state.sort;
  mobileSortSelect.value = state.sort;
  priceMinInput.value = state.minPrice;
  priceMaxInput.value = state.maxPrice;
  mPriceMinInput.value = state.minPrice;
  mPriceMaxInput.value = state.maxPrice;

  for (const radio of document.querySelectorAll('input[name="category"], input[name="m-category"]')) {
    radio.checked = radio.value === state.category;
  }
  for (const cb of document.querySelectorAll('input[name="brand"], input[name="m-brand"]')) {
    cb.checked = state.brands.includes(cb.value);
  }
  for (const cb of document.querySelectorAll('input[name="ram"], input[name="m-ram"]')) {
    cb.checked = state.rams.includes(cb.value);
  }
  for (const cb of document.querySelectorAll('input[name="storage"], input[name="m-storage"]')) {
    cb.checked = state.storages.includes(cb.value);
  }

  // Update active navigation link & headings
  const activeNavCat = state.category || 'all';
  for (const navEl of document.querySelectorAll('[data-nav-cat]')) {
    if (navEl.getAttribute('data-nav-cat') === activeNavCat) {
      navEl.setAttribute('aria-current', 'page');
    } else {
      navEl.removeAttribute('aria-current');
    }
  }

  if (state.category && CATEGORY_LABELS[state.category]) {
    catalogHeading.textContent = `Κατάλογος Laptop — ${CATEGORY_LABELS[state.category]}`;
    breadcrumbCategory.textContent = CATEGORY_LABELS[state.category];
  } else {
    catalogHeading.textContent = 'Κατάλογος Laptop';
    breadcrumbCategory.textContent = 'Laptop';
  }

  const activeMobileCount =
    (state.category ? 1 : 0) +
    state.brands.length +
    state.rams.length +
    state.storages.length +
    (state.minPrice ? 1 : 0) +
    (state.maxPrice ? 1 : 0);
  toggleFiltersLabel.textContent =
    activeMobileCount > 0 ? `Φίλτρα (${activeMobileCount})` : 'Φίλτρα';
}

function validatePriceInputs(minStr, maxStr, errEl, errTextEl, maxInputEl) {
  const minVal = minStr.trim() !== '' ? Number(minStr) : null;
  const maxVal = maxStr.trim() !== '' ? Number(maxStr) : null;

  if (minVal !== null && (!Number.isFinite(minVal) || minVal < 0)) {
    errTextEl.textContent = 'Η ελάχιστη τιμή πρέπει να είναι μη αρνητικός αριθμός.';
    errEl.hidden = false;
    return false;
  }
  if (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < 0)) {
    errTextEl.textContent = 'Η μέγιστη τιμή πρέπει να είναι μη αρνητικός αριθμός.';
    errEl.hidden = false;
    maxInputEl.setAttribute('aria-invalid', 'true');
    return false;
  }
  if (minVal !== null && maxVal !== null && minVal > maxVal) {
    errTextEl.textContent = 'Η μέγιστη τιμή πρέπει να είναι μεγαλύτερη από την ελάχιστη.';
    errEl.hidden = false;
    maxInputEl.setAttribute('aria-invalid', 'true');
    return false;
  }

  errEl.hidden = true;
  maxInputEl.removeAttribute('aria-invalid');
  return true;
}

function buildQueryParams() {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.category) params.set('category', state.category);
  if (state.brands.length > 0) params.set('brand', state.brands.join(','));
  if (state.rams.length > 0) params.set('ram', state.rams.join(','));
  if (state.storages.length > 0) params.set('storage', state.storages.join(','));
  if (state.minPrice) params.set('minPrice', state.minPrice);
  if (state.maxPrice) params.set('maxPrice', state.maxPrice);
  if (state.sort && state.sort !== 'featured') params.set('sort', state.sort);
  return params;
}

function renderActiveFilterChips() {
  activeFiltersList.replaceChildren();
  const chips = [];

  if (state.category && CATEGORY_LABELS[state.category]) {
    chips.push({
      label: `Κατηγορία: ${CATEGORY_LABELS[state.category]}`,
      onRemove: () => {
        state.category = '';
        applyAndFetch();
      },
    });
  }
  for (const b of state.brands) {
    chips.push({
      label: b,
      onRemove: () => {
        state.brands = state.brands.filter((item) => item !== b);
        applyAndFetch();
      },
    });
  }
  for (const r of state.rams) {
    chips.push({
      label: `${r} GB RAM`,
      onRemove: () => {
        state.rams = state.rams.filter((item) => item !== r);
        applyAndFetch();
      },
    });
  }
  for (const s of state.storages) {
    chips.push({
      label: formatStorageGb(Number(s)),
      onRemove: () => {
        state.storages = state.storages.filter((item) => item !== s);
        applyAndFetch();
      },
    });
  }
  if (state.minPrice) {
    chips.push({
      label: `Από ${state.minPrice} €`,
      onRemove: () => {
        state.minPrice = '';
        applyAndFetch();
      },
    });
  }
  if (state.maxPrice) {
    chips.push({
      label: `Έως ${state.maxPrice} €`,
      onRemove: () => {
        state.maxPrice = '';
        applyAndFetch();
      },
    });
  }
  if (state.q) {
    chips.push({
      label: `Αναζήτηση: «${state.q}»`,
      onRemove: () => {
        state.q = '';
        applyAndFetch();
      },
    });
  }

  if (chips.length === 0) {
    activeFiltersBar.hidden = true;
    return;
  }

  activeFiltersBar.hidden = false;
  for (const chip of chips) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-chip-btn';
    btn.setAttribute('aria-label', `Αφαίρεση φίλτρου ${chip.label}`);
    const span = document.createElement('span');
    span.textContent = chip.label;
    btn.appendChild(span);
    btn.appendChild(createMaterialIcon('close'));
    btn.addEventListener('click', chip.onRemove);
    activeFiltersList.appendChild(btn);
  }
}

async function handleAddToCart(product, buttonEl) {
  errorBanner.hidden = true;
  feedbackBanner.hidden = true;
  buttonEl.disabled = true;

  try {
    const result = await fetchJson('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId: product.id, quantity: 1 }),
    });

    updateHeaderCartBadge(result?.cart?.summary?.totalQty ?? 0);
    feedbackText.textContent =
      result.message || `Το «${product.shortTitle}» προστέθηκε στο καλάθι σας.`;
    feedbackBanner.hidden = false;
  } catch (err) {
    errorText.textContent = err.message || 'Αδυναμία προσθήκης στο καλάθι.';
    errorBanner.hidden = false;
  } finally {
    buttonEl.disabled = product.stockQty <= 0;
  }
}

function renderProductCard(product) {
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

  const h2 = document.createElement('h2');
  h2.className = 'product-card-title';
  const titleLink = document.createElement('a');
  titleLink.href = productUrl;
  titleLink.textContent = product.title;
  h2.appendChild(titleLink);
  topDiv.appendChild(h2);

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

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'btn btn-primary btn-full';

  if (product.stockQty <= 0) {
    addBtn.disabled = true;
    addBtn.appendChild(createMaterialIcon('remove_shopping_cart'));
    const labelSpan = document.createElement('span');
    labelSpan.textContent = 'Εξαντλημένο';
    addBtn.appendChild(labelSpan);
  } else {
    addBtn.appendChild(createMaterialIcon('add_shopping_cart'));
    const labelSpan = document.createElement('span');
    labelSpan.textContent = 'Προσθήκη στο καλάθι';
    addBtn.appendChild(labelSpan);
    addBtn.addEventListener('click', () => handleAddToCart(product, addBtn));
  }

  footer.appendChild(addBtn);
  article.appendChild(footer);
  return article;
}

async function fetchAndRenderProducts() {
  errorBanner.hidden = true;
  catalogLoading.hidden = false;
  productGrid.hidden = true;
  emptyResults.hidden = true;

  const params = buildQueryParams();
  const qs = params.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);

  renderActiveFilterChips();

  try {
    const apiUrl = qs ? `/api/products?${qs}` : '/api/products';
    const data = await fetchJson(apiUrl);
    const list = data.products || [];
    const total = data.totalCount ?? list.length;

    resultsCountEl.textContent = `Εμφάνιση ${list.length} από ${total} laptop`;
    mobileResultsCountEl.textContent = `${list.length} από ${total} laptop`;

    productGrid.replaceChildren();
    catalogLoading.hidden = true;

    if (list.length === 0) {
      productGrid.hidden = true;
      emptyResults.hidden = false;
      return;
    }

    for (const product of list) {
      productGrid.appendChild(renderProductCard(product));
    }
    productGrid.hidden = false;
  } catch (err) {
    catalogLoading.hidden = true;
    resultsCountEl.textContent = 'Σφάλμα φόρτωσης';
    mobileResultsCountEl.textContent = 'Σφάλμα φόρτωσης';
    errorText.textContent = err.message || 'Αδυναμία φόρτωσης καταλόγου laptop.';
    errorBanner.hidden = false;
  }
}

function applyAndFetch() {
  syncInputsFromState();
  fetchAndRenderProducts();
}

function clearAllFilters() {
  state.q = '';
  state.category = '';
  state.brands = [];
  state.rams = [];
  state.storages = [];
  state.minPrice = '';
  state.maxPrice = '';
  priceErrorEl.hidden = true;
  mPriceErrorEl.hidden = true;
  priceMaxInput.removeAttribute('aria-invalid');
  mPriceMaxInput.removeAttribute('aria-invalid');
  applyAndFetch();
}

// Desktop Sidebar Listeners
for (const radio of document.querySelectorAll('input[name="category"]')) {
  radio.addEventListener('change', (e) => {
    state.category = e.target.value;
    applyAndFetch();
  });
}

for (const cb of document.querySelectorAll('input[name="brand"]')) {
  cb.addEventListener('change', () => {
    state.brands = Array.from(document.querySelectorAll('input[name="brand"]:checked')).map(
      (el) => el.value
    );
    applyAndFetch();
  });
}

for (const cb of document.querySelectorAll('input[name="ram"]')) {
  cb.addEventListener('change', () => {
    state.rams = Array.from(document.querySelectorAll('input[name="ram"]:checked')).map(
      (el) => el.value
    );
    applyAndFetch();
  });
}

for (const cb of document.querySelectorAll('input[name="storage"]')) {
  cb.addEventListener('change', () => {
    state.storages = Array.from(document.querySelectorAll('input[name="storage"]:checked')).map(
      (el) => el.value
    );
    applyAndFetch();
  });
}

document.getElementById('apply-price-btn').addEventListener('click', () => {
  if (!validatePriceInputs(priceMinInput.value, priceMaxInput.value, priceErrorEl, priceErrorText, priceMaxInput)) {
    return;
  }
  state.minPrice = priceMinInput.value.trim();
  state.maxPrice = priceMaxInput.value.trim();
  applyAndFetch();
});

sortSelect.addEventListener('change', (e) => {
  state.sort = e.target.value;
  applyAndFetch();
});

mobileSortSelect.addEventListener('change', (e) => {
  state.sort = e.target.value;
  applyAndFetch();
});

document.getElementById('clear-all-filters-btn').addEventListener('click', clearAllFilters);
document.getElementById('empty-reset-btn').addEventListener('click', clearAllFilters);

// Search Form Listener (fetch directly without full page reload)
searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  state.q = searchInput.value.trim();
  applyAndFetch();
});

// Mobile Collapsible Filter Panel + Focus Management
function closeMobileFilters(restoreFocus = false) {
  toggleFiltersBtn.setAttribute('aria-expanded', 'false');
  mobileFiltersPanel.hidden = true;
  if (restoreFocus) {
    toggleFiltersBtn.focus();
  }
}

toggleFiltersBtn.addEventListener('click', () => {
  const isExpanded = toggleFiltersBtn.getAttribute('aria-expanded') === 'true';
  if (isExpanded) {
    closeMobileFilters(false);
  } else {
    toggleFiltersBtn.setAttribute('aria-expanded', 'true');
    mobileFiltersPanel.hidden = false;
    document.getElementById('m-clear-filters-btn').focus();
  }
});

mobileFiltersPanel.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMobileFilters(true);
  }
});

document.getElementById('m-clear-filters-btn').addEventListener('click', () => {
  clearAllFilters();
});

document.getElementById('m-apply-filters-btn').addEventListener('click', () => {
  if (
    !validatePriceInputs(
      mPriceMinInput.value,
      mPriceMaxInput.value,
      mPriceErrorEl,
      mPriceErrorText,
      mPriceMaxInput
    )
  ) {
    return;
  }

  const checkedCat = document.querySelector('input[name="m-category"]:checked');
  state.category = checkedCat ? checkedCat.value : '';
  state.brands = Array.from(document.querySelectorAll('input[name="m-brand"]:checked')).map(
    (el) => el.value
  );
  state.rams = Array.from(document.querySelectorAll('input[name="m-ram"]:checked')).map(
    (el) => el.value
  );
  state.storages = Array.from(document.querySelectorAll('input[name="m-storage"]:checked')).map(
    (el) => el.value
  );
  state.minPrice = mPriceMinInput.value.trim();
  state.maxPrice = mPriceMaxInput.value.trim();

  applyAndFetch();
  closeMobileFilters(true);
});

hydrateStateFromUrl();
syncInputsFromState();
syncHeaderCart();
fetchAndRenderProducts();
