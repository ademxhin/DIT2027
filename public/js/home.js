import { fetchJson } from './api.js';
import {
  buildCategoryUrl,
  createMaterialIcon,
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
  const card = document.createElement('div');
  card.className = 'category-card';

  const link = document.createElement('a');
  link.href = buildCategoryUrl(cat.slug);
  link.className = 'category-card-main';
  link.style.textDecoration = 'none';

  const iconBox = document.createElement('span');
  iconBox.className = 'category-icon-box';
  iconBox.setAttribute('aria-hidden', 'true');
  iconBox.appendChild(createMaterialIcon(cat.icon || 'category'));
  link.appendChild(iconBox);

  const textWrap = document.createElement('div');
  const h3 = document.createElement('h3');
  h3.className = 'category-title';
  h3.textContent = cat.name;

  const desc = document.createElement('p');
  desc.className = 'category-desc';
  desc.textContent = cat.description;

  textWrap.appendChild(h3);
  textWrap.appendChild(desc);
  link.appendChild(textWrap);
  card.appendChild(link);

  if (cat.subcategories && cat.subcategories.length > 0) {
    const subsDiv = document.createElement('div');
    subsDiv.className = 'category-sub-pills';
    for (const sub of cat.subcategories) {
      const subLink = document.createElement('a');
      subLink.href = buildCategoryUrl(sub.slug);
      subLink.className = 'categories-drawer-sublink';
      subLink.textContent = sub.name;
      subsDiv.appendChild(subLink);
    }
    card.appendChild(subsDiv);
  }

  const footer = document.createElement('div');
  footer.className = 'category-footer-link';
  const countSpan = document.createElement('span');
  countSpan.textContent = `${cat.productCount} ${cat.productCount === 1 ? 'προϊόν' : 'προϊόντα'}`;
  footer.appendChild(countSpan);

  const goLink = document.createElement('a');
  goLink.href = buildCategoryUrl(cat.slug);
  goLink.className = 'text-action-link';
  goLink.setAttribute('aria-label', `Προβολή κατηγορίας ${cat.name}`);
  goLink.appendChild(createMaterialIcon('arrow_forward'));
  footer.appendChild(goLink);

  card.appendChild(footer);
  return card;
}

async function loadHomeCategories() {
  const categories = await initCategoryDrawer();
  if (!categoriesGrid || !categories) return;

  categoriesGrid.replaceChildren();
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
