import { fetchJson } from './api.js';
import {
  buildCategoryUrl,
  createIcon,
  initCategoryDrawer,
  renderProductCard,
  syncHeaderCart,
} from './common.js';

const headerSearchInput = document.getElementById('header-search-input');
const breadcrumbEl = document.getElementById('catalog-breadcrumb');
const headingEl = document.getElementById('catalog-heading');
const subtitleEl = document.getElementById('catalog-subtitle');
const subcatsBar = document.getElementById('subcategories-bar');

const errorBanner = document.getElementById('catalog-error');
const errorText = document.getElementById('catalog-error-text');
const loadingEl = document.getElementById('catalog-loading');
const emptyEl = document.getElementById('catalog-empty');
const emptyClearBtn = document.getElementById('empty-clear-btn');
const productsGrid = document.getElementById('products-grid');

const toggleFiltersBtn = document.getElementById('toggle-filters-btn');
const toggleFiltersLabel = document.getElementById('toggle-filters-label');
const filtersSidebar = document.getElementById('filters-sidebar');

const categorySelect = document.getElementById('filter-category-select');
const priceMinInput = document.getElementById('price-min');
const priceMaxInput = document.getElementById('price-max');
const priceErrorEl = document.getElementById('price-error');
const priceErrorText = document.getElementById('price-error-text');
const brandOptionsEl = document.getElementById('brand-options');
const ramFieldset = document.getElementById('ram-fieldset');
const ramOptionsEl = document.getElementById('ram-options');
const storageFieldset = document.getElementById('storage-fieldset');
const storageOptionsEl = document.getElementById('storage-options');
const offerCheckbox = document.getElementById('filter-offer');
const clearFiltersBtn = document.getElementById('clear-filters-btn');

const mobileCountEl = document.getElementById('mobile-results-count');
const desktopCountEl = document.getElementById('desktop-results-count');
const mobileSortSelect = document.getElementById('mobile-sort-select');
const desktopSortSelect = document.getElementById('desktop-sort-select');
const activeFiltersBar = document.getElementById('active-filters-bar');

const results = document.getElementById('catalog-results');
const showResults = document.getElementById('show-results-btn');
let allCategories = [];
let latestRequest = 0;
let chipFocusIndex = null;
let state = {
  q: '',
  category: '',
  brands: [],
  ram: [],
  storage: [],
  minPrice: '',
  maxPrice: '',
  offer: false,
  sort: 'featured',
};

function readStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const parseList = (key) => {
    const out = [];
    for (const raw of params.getAll(key)) {
      for (const p of raw.split(',')) {
        const v = p.trim();
        if (v && !out.includes(v)) out.push(v);
      }
    }
    return out;
  };

  state = {
    q: (params.get('q') || '').trim(),
    category: (params.get('category') || '').trim(),
    brands: parseList('brand'),
    ram: parseList('ram'),
    storage: parseList('storage'),
    minPrice: (params.get('minPrice') || '').trim(),
    maxPrice: (params.get('maxPrice') || '').trim(),
    offer: params.get('offer') === '1' || params.get('offer') === 'true',
    sort: (params.get('sort') || 'featured').trim(),
  };
}

function writeStateToUrl() {
  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.category) params.set('category', state.category);
  if (state.brands.length) params.set('brand', state.brands.join(','));
  if (state.ram.length) params.set('ram', state.ram.join(','));
  if (state.storage.length) params.set('storage', state.storage.join(','));
  if (state.minPrice) params.set('minPrice', state.minPrice);
  if (state.maxPrice) params.set('maxPrice', state.maxPrice);
  if (state.offer) params.set('offer', '1');
  if (state.sort && state.sort !== 'featured') params.set('sort', state.sort);

  const qs = params.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

function syncStaticInputs() {
  if (headerSearchInput) headerSearchInput.value = state.q;
  if (categorySelect) categorySelect.value = state.category;
  if (priceMinInput) priceMinInput.value = state.minPrice;
  if (priceMaxInput) priceMaxInput.value = state.maxPrice;
  if (offerCheckbox) offerCheckbox.checked = state.offer;
  if (mobileSortSelect) mobileSortSelect.value = state.sort;
  if (desktopSortSelect) desktopSortSelect.value = state.sort;
}

function populateCategorySelect(categories) {
  if (!categorySelect) return;
  categorySelect.replaceChildren();

  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = 'Όλες οι κατηγορίες';
  categorySelect.appendChild(defaultOpt);

  for (const cat of categories) {
    const opt = document.createElement('option');
    opt.value = cat.slug;
    opt.textContent = `${cat.name} (${cat.productCount})`;
    categorySelect.appendChild(opt);

    for (const sub of cat.subcategories || []) {
      const subOpt = document.createElement('option');
      subOpt.value = sub.slug;
      subOpt.textContent = `— ${sub.name} (${sub.productCount})`;
      categorySelect.appendChild(subOpt);
    }
  }
  categorySelect.value = state.category;
}

function renderDynamicFilterGroup(container, fieldset, options, selectedValues, name, onToggle) {
  // Refresh checks in place so Tab and Space can be used without losing focus.
  const key = JSON.stringify(options);
  if (container.dataset.options === key) {
    for (const input of container.querySelectorAll('input')) {
      input.checked = selectedValues.includes(input.value);
    }
    return;
  }
  container.dataset.options = key;
  container.replaceChildren();
  if (!options || options.length === 0) {
    if (fieldset) fieldset.hidden = true;
    return;
  }
  if (fieldset) fieldset.hidden = false;

  const seen = new Set();
  for (const opt of options) {
    const value = typeof opt === 'string' ? opt : opt.value;
    if (seen.has(value)) continue;
    seen.add(value);
    const labelText = typeof opt === 'string' ? opt : opt.label;

    const label = document.createElement('label');
    label.className = 'checkbox-row';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = name;
    input.value = value;
    input.className = 'checkbox-input';
    input.checked = selectedValues.includes(value);
    input.addEventListener('change', () => onToggle(value, input.checked));

    const span = document.createElement('span');
    span.textContent = labelText;

    label.appendChild(input);
    label.appendChild(span);
    container.appendChild(label);
  }
}

function renderBreadcrumbsAndHeader(activeCategory) {
  breadcrumbEl.replaceChildren();

  const homeLink = document.createElement('a');
  homeLink.href = '/index.html';
  homeLink.textContent = 'Αρχική';
  breadcrumbEl.appendChild(homeLink);

  const sep1 = document.createElement('span');
  sep1.setAttribute('aria-hidden', 'true');
  sep1.textContent = '/';
  breadcrumbEl.appendChild(sep1);

  if (!activeCategory) {
    const cur = document.createElement('span');
    cur.className = 'breadcrumb-current';
    cur.setAttribute('aria-current', 'page');
    cur.textContent = state.offer ? 'Προσφορές' : 'Όλα τα προϊόντα';
    breadcrumbEl.appendChild(cur);

    headingEl.textContent = state.q
      ? `Αποτελέσματα για «${state.q}»`
      : state.offer
        ? 'Προσφορές e-shop.gr'
        : 'Όλα τα προϊόντα';
    subtitleEl.hidden = true;
    subcatsBar.hidden = true;
    return;
  }

  if (activeCategory.parentSlug) {
    const parentLink = document.createElement('a');
    parentLink.href = buildCategoryUrl(activeCategory.parentSlug);
    parentLink.textContent = activeCategory.parentName;
    breadcrumbEl.appendChild(parentLink);

    const sep2 = document.createElement('span');
    sep2.setAttribute('aria-hidden', 'true');
    sep2.textContent = '/';
    breadcrumbEl.appendChild(sep2);
  }

  const cur = document.createElement('span');
  cur.className = 'breadcrumb-current';
  cur.setAttribute('aria-current', 'page');
  cur.textContent = activeCategory.name;
  breadcrumbEl.appendChild(cur);

  headingEl.textContent = state.q ? `${activeCategory.name} — «${state.q}»` : activeCategory.name;
  subtitleEl.textContent = activeCategory.description;
  subtitleEl.hidden = false;

  // Render subcategory pills if parent or sibling subcategories exist
  const parentSlug = activeCategory.parentSlug || activeCategory.slug;
  const parentCat = allCategories.find((c) => c.slug === parentSlug);
  if (parentCat && parentCat.subcategories && parentCat.subcategories.length > 0) {
    subcatsBar.replaceChildren();

    const allPill = document.createElement('a');
    allPill.href = buildCategoryUrl(parentCat.slug);
    allPill.className = `subcat-pill${state.category === parentCat.slug ? ' subcat-pill--active' : ''}`;
    if (state.category === parentCat.slug) allPill.setAttribute('aria-current', 'true');
    allPill.textContent = `Όλα (${parentCat.name})`;
    subcatsBar.appendChild(allPill);

    for (const sub of parentCat.subcategories) {
      const pill = document.createElement('a');
      pill.href = buildCategoryUrl(sub.slug);
      pill.className = `subcat-pill${state.category === sub.slug ? ' subcat-pill--active' : ''}`;
      if (state.category === sub.slug) pill.setAttribute('aria-current', 'true');
      pill.textContent = `${sub.name} (${sub.productCount})`;
      subcatsBar.appendChild(pill);
    }
    subcatsBar.hidden = false;
  } else {
    subcatsBar.hidden = true;
  }
}

function renderActiveFilterChips(activeCategory) {
  activeFiltersBar.replaceChildren();
  const chips = [];

  if (state.q) {
    chips.push({
      label: `Αναζήτηση: «${state.q}»`,
      onRemove: () => { state.q = ''; },
    });
  }
  if (state.category) {
    chips.push({
      label: `Κατηγορία ${activeCategory?.name || state.category}`,
      onRemove: () => { state.category = ''; state.ram = []; state.storage = []; },
    });
  }
  for (const b of state.brands) {
    chips.push({
      label: `Μάρκα: ${b}`,
      onRemove: () => { state.brands = state.brands.filter((x) => x !== b); },
    });
  }
  for (const r of state.ram) {
    chips.push({
      label: `RAM: ${r} GB`,
      onRemove: () => { state.ram = state.ram.filter((x) => x !== r); },
    });
  }
  for (const s of state.storage) {
    chips.push({
      label: `Χώρος ${s === '1024' ? '1 TB' : `${s} GB`}`,
      onRemove: () => { state.storage = state.storage.filter((x) => x !== s); },
    });
  }
  if (state.minPrice || state.maxPrice) {
    chips.push({
      label: `Τιμή: ${state.minPrice || '0'}€ – ${state.maxPrice || '∞'}€`,
      onRemove: () => { state.minPrice = ''; state.maxPrice = ''; },
    });
  }
  if (state.offer) {
    chips.push({
      label: 'Μόνο προσφορές',
      onRemove: () => { state.offer = false; },
    });
  }

  if (chips.length === 0) {
    activeFiltersBar.hidden = true;
    return;
  }

  for (const [index, chip] of chips.entries()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-chip';
    btn.setAttribute('aria-label', `Αφαίρεση φίλτρου ${chip.label}`);

    const text = document.createElement('span');
    text.textContent = chip.label;
    btn.appendChild(text);
    btn.appendChild(createIcon('close'));

    btn.addEventListener('click', () => {
      chipFocusIndex = index;
      chip.onRemove();
      syncStaticInputs();
      writeStateToUrl();
      loadProducts();
    });
    activeFiltersBar.appendChild(btn);
  }
  activeFiltersBar.hidden = false;
}

function validatePrices() {
  const min = state.minPrice ? Number(state.minPrice) : 0;
  const max = state.maxPrice ? Number(state.maxPrice) : Infinity;
  const inputs = [priceMinInput, priceMaxInput];
  let error = '';
  if (min < 0 || max < 0) {
    error = 'Η τιμή δεν μπορεί να είναι αρνητική.';
  } else if (inputs.some(input => !input.validity.valid || /e/i.test(input.value))
      || Number.isNaN(min) || Number.isNaN(max)) {
    error = 'Δώσε τιμή με έως δύο δεκαδικά ψηφία.';
  } else if (min > max) {
    error = 'Η ελάχιστη τιμή δεν μπορεί να υπερβαίνει τη μέγιστη.';
  }
  const invalid = inputs.map((input, i) =>
    !input.validity.valid || /e/i.test(input.value) || Number.isNaN(i ? max : min)
  );
  const rangeConflict = !invalid.some(Boolean) && min > max;
  inputs.forEach((input, i) => {
    input.setAttribute('aria-invalid', String(invalid[i] || rangeConflict));
  });
  priceErrorText.textContent = error;
  priceErrorEl.hidden = !error;
  return !error;
}

async function loadProducts() {
  const request = ++latestRequest;
  if (!validatePrices()) {
    loadingEl.hidden = true;
    productsGrid.hidden = true;
    emptyEl.hidden = true;
    mobileCountEl.textContent = desktopCountEl.textContent = 'Έλεγξε την τιμή';
    return;
  }

  errorBanner.hidden = true;
  loadingEl.hidden = false;
  emptyEl.hidden = true;
  productsGrid.hidden = true;

  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.category) params.set('category', state.category);
  if (state.brands.length) params.set('brand', state.brands.join(','));
  if (state.ram.length) params.set('ram', state.ram.join(','));
  if (state.storage.length) params.set('storage', state.storage.join(','));
  if (state.minPrice) params.set('minPrice', state.minPrice);
  if (state.maxPrice) params.set('maxPrice', state.maxPrice);
  if (state.offer) params.set('offer', '1');
  if (state.sort) params.set('sort', state.sort);

  try {
    const data = await fetchJson(`/api/products?${params.toString()}`);

    if (request !== latestRequest) return;
    renderBreadcrumbsAndHeader(data.activeCategory);
    renderActiveFilterChips(data.activeCategory);
    const laptopsLink = document.getElementById('nav-laptops');
    if (state.category === 'laptops') laptopsLink.setAttribute('aria-current', 'page');
    else laptopsLink.removeAttribute('aria-current');
    document.title = `${headingEl.textContent} — e-shop.gr`;
    if (chipFocusIndex !== null) {
      const next = activeFiltersBar.children[chipFocusIndex] || activeFiltersBar.lastElementChild;
      (next || results).focus();
      chipFocusIndex = null;
    }

    renderDynamicFilterGroup(
      brandOptionsEl,
      document.getElementById('brand-fieldset'),
      data.availableFilters?.brands || [],
      state.brands,
      'brand',
      (val, checked) => {
        state.brands = checked
          ? [...new Set([...state.brands, val])]
          : state.brands.filter((x) => x !== val);
        writeStateToUrl();
        loadProducts();
      }
    );

    renderDynamicFilterGroup(
      ramOptionsEl,
      ramFieldset,
      data.availableFilters?.ram || [],
      state.ram,
      'ram',
      (val, checked) => {
        state.ram = checked
          ? [...new Set([...state.ram, val])]
          : state.ram.filter((x) => x !== val);
        writeStateToUrl();
        loadProducts();
      }
    );

    renderDynamicFilterGroup(
      storageOptionsEl,
      storageFieldset,
      data.availableFilters?.storage || [],
      state.storage,
      'storage',
      (val, checked) => {
        state.storage = checked
          ? [...new Set([...state.storage, val])]
          : state.storage.filter((x) => x !== val);
        writeStateToUrl();
        loadProducts();
      }
    );

    const countText = `${data.totalCount} ${data.totalCount === 1 ? 'προϊόν' : 'προϊόντα'}`;
    showResults.textContent = data.totalCount ? `Δες ${countText}` : 'Δες τα αποτελέσματα';
    // Announce a new price bound even when it leaves the result count unchanged.
    const bounds = [
      state.minPrice && `από ${state.minPrice} ευρώ`,
      state.maxPrice && `έως ${state.maxPrice} ευρώ`,
    ].filter(Boolean);
    for (const counter of [mobileCountEl, desktopCountEl]) {
      if (!counter) continue;
      const detail = document.createElement('span');
      detail.className = 'sr-only';
      detail.textContent = bounds.length ? `. Τιμή ${bounds.join(' ')}.` : '';
      counter.setAttribute('aria-atomic', 'true');
      counter.replaceChildren(countText, detail);
    }

    loadingEl.hidden = true;
    productsGrid.replaceChildren();

    if (!data.products || data.products.length === 0) {
      emptyEl.hidden = false;
    } else {
      for (const product of data.products) {
        productsGrid.appendChild(renderProductCard(product));
      }
      productsGrid.hidden = false;
    }
  } catch (err) {
    if (request !== latestRequest) return;
    mobileCountEl.textContent = desktopCountEl.textContent = 'Σφάλμα';
    loadingEl.hidden = true;
    errorText.textContent = err.message || 'Αδυναμία φόρτωσης προϊόντων.';
    errorBanner.hidden = false;
  }
}

function clearAllFilters() {
  clearTimeout(priceTimer);
  state = {
    q: '',
    category: '',
    brands: [],
    ram: [],
    storage: [],
    minPrice: '',
    maxPrice: '',
    offer: false,
    sort: 'featured',
  };
  syncStaticInputs();
  writeStateToUrl();
  loadProducts();
  if (document.activeElement === emptyClearBtn) results.focus();
}

// Event bindings
if (toggleFiltersBtn && filtersSidebar) {
  toggleFiltersBtn.addEventListener('click', () => {
    const isOpen = filtersSidebar.classList.toggle('is-open');
    toggleFiltersBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) clearFiltersBtn.focus();
    if (toggleFiltersLabel) {
      toggleFiltersLabel.textContent = isOpen ? 'Κλείσιμο φίλτρων' : 'Φίλτρα';
    }
  });
}

function closeMobileFilters() {
  filtersSidebar.classList.remove('is-open');
  toggleFiltersBtn.setAttribute('aria-expanded', 'false');
  toggleFiltersLabel.textContent = 'Φίλτρα';
}

showResults.addEventListener('click', () => {
  if (!validatePrices()) {
    (priceMinInput.getAttribute('aria-invalid') === 'true' ? priceMinInput : priceMaxInput).focus();
    return;
  }
  closeMobileFilters();
  results.focus();
  results.scrollIntoView({ block: 'start' });
});

filtersSidebar.addEventListener('keydown', event => {
  if (event.key === 'Escape' && toggleFiltersBtn.offsetWidth) {
    event.stopPropagation();
    closeMobileFilters();
    toggleFiltersBtn.focus();
  }
});

if (categorySelect) {
  categorySelect.addEventListener('change', () => {
    state.category = categorySelect.value;
    state.brands = [];
    state.ram = [];
    state.storage = [];
    writeStateToUrl();
    loadProducts();
  });
}

let priceTimer = null;
const onPriceChange = () => {
  state.minPrice = priceMinInput.value.trim();
  state.maxPrice = priceMaxInput.value.trim();
  ++latestRequest;
  clearTimeout(priceTimer);
  priceTimer = setTimeout(() => {
    writeStateToUrl();
    loadProducts();
  }, 250);
};
if (priceMinInput) priceMinInput.addEventListener('input', onPriceChange);
if (priceMaxInput) priceMaxInput.addEventListener('input', onPriceChange);

if (offerCheckbox) {
  offerCheckbox.addEventListener('change', () => {
    state.offer = offerCheckbox.checked;
    writeStateToUrl();
    loadProducts();
  });
}

const onSortChange = (val) => {
  state.sort = val;
  syncStaticInputs();
  writeStateToUrl();
  loadProducts();
};
if (mobileSortSelect) mobileSortSelect.addEventListener('change', () => onSortChange(mobileSortSelect.value));
if (desktopSortSelect) desktopSortSelect.addEventListener('change', () => onSortChange(desktopSortSelect.value));

if (clearFiltersBtn) clearFiltersBtn.addEventListener('click', clearAllFilters);
if (emptyClearBtn) emptyClearBtn.addEventListener('click', clearAllFilters);

async function init() {
  readStateFromUrl();
  syncStaticInputs();
  syncHeaderCart();
  const cats = await initCategoryDrawer();
  allCategories = cats || [];
  populateCategorySelect(allCategories);
  await loadProducts();
}

init();
