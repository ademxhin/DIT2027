import { fetchJson } from './api.js';
import {
  buildCategoryUrl,
  createIcon,
  initCategoryDrawer,
  renderProductCard,
  syncHeaderCart,
} from './common.js';

const categoriesGrid = document.getElementById('home-categories-grid');
const featuredGrid = document.getElementById('featured-grid');
const featuredLoading = document.getElementById('featured-loading');
const errorBanner = document.getElementById('home-error-banner');
const errorText = document.getElementById('home-error-text');
const retryBtn = document.getElementById('home-retry-btn');

function renderCategoryCard(cat) {
  const link = document.createElement('a');
  link.href = buildCategoryUrl(cat.slug);
  link.className = 'category-card-main';
  const label = document.createElement('span');
  label.textContent = cat.name;
  link.append(createIcon(cat.icon || 'category'), label);
  return link;
}

async function loadHomeCategories() {
  const categories = await initCategoryDrawer();
  if (!categoriesGrid || !categories) return;

  categoriesGrid.replaceChildren();
  if (!categories.length) categoriesGrid.textContent = 'Αδυναμία φόρτωσης. Ανανέωσε τη σελίδα.';
  for (const cat of categories) {
    categoriesGrid.appendChild(renderCategoryCard(cat));
  }
}

async function loadFeaturedProducts() {
  errorBanner.hidden = true;
  featuredLoading.hidden = false;
  featuredGrid.hidden = true;

  try {
    const data = await fetchJson('/api/products?featured=1');
    featuredGrid.replaceChildren();

    for (const product of data.products) {
      featuredGrid.appendChild(renderProductCard(product));
    }

    featuredLoading.hidden = true;
    featuredGrid.hidden = false;
  } catch (err) {
    featuredLoading.hidden = true;
    errorText.textContent = err.message || 'Αδυναμία φόρτωσης επιλεγμένων προϊόντων.';
    errorBanner.hidden = false;
  }
}

retryBtn.addEventListener('click', loadFeaturedProducts);

syncHeaderCart();
loadHomeCategories();
loadFeaturedProducts();
