// Run with "node tests/qase-catalog.cjs" against a seeded test instance.
// The exported Qase cases are checked against cases.csv by docs/qase/verify_import.py.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const cases = require('../docs/qase/DIT2027-2026-12-30.json').suites[0].cases;
const baseURL = process.env.BASE_URL || 'http://127.0.0.1:3000';
const viewport = { width: 1440, height: 900 };
const settings = { viewport, baseURL, locale: 'el-GR', reducedMotion: 'reduce' };
const output = path.resolve(process.env.OUT || 'test-results/qase', 'catalog.json');
const ram = '[name=ram][value="16"]';
const ssd = '[name=storage][value="512"]';
const searchBox = '#header-search-input';
const quantity = '#pdp-qty-input';
const grid = '#products-grid .product-card';
const lenovo = { id: 2, sku: 'PER.924205', name: 'Lenovo V15 G4 AMN', cents: 68900 };
const asus = { id: 4, sku: 'PER.925309', name: 'ASUS Vivobook 15', cents: 58900 };
const cents = text => Number(text.replace(/\D/g, ''));
const ids = items => items.map(x => x.id).sort((a, b) => a - b);

async function read(page, selector) {
  const element = page.locator(selector);
  await element.waitFor({ state: 'visible' });
  return (await element.innerText()).trim();
}

async function catalog(page, count) {
  await page.waitForSelector('#products-grid:visible');
  const heading = await read(page, '#desktop-results-count');
  assert.equal(Number.parseInt(heading, 10), count);
  const items = await page.locator(grid).evaluateAll(cards => cards.map(card => {
    const link = card.querySelector('.product-card-title a');
    return {
      id: Number(new URL(link.href).searchParams.get('id')),
      name: link.innerText,
      specs: card.querySelector('.product-summary-text').innerText,
      cents: Number(card.querySelector('.product-price').innerText.replace(/\D/g, ''))
    };
  }));
  assert.equal(items.length, count);
  return items;
}

async function checkFilters(page, hasPrice = true) {
  assert.equal(await page.inputValue('#filter-category-select'), 'laptops');
  assert(await page.isChecked(ram));
  assert(await page.isChecked(ssd));
  assert.equal(await page.inputValue('#price-min'), hasPrice ? '500' : '');
  assert.equal(await page.inputValue('#price-max'), hasPrice ? '800' : '');
}

async function filtered(page) {
  const items = await catalog(page, 5);
  await checkFilters(page);
  assert.deepEqual(ids(items), [2, 3, 4, 5, 35]);
  for (const item of items) {
    assert.match(item.specs, /16 GB RAM/);
    assert.match(item.specs, /512 GB SSD/);
    assert(item.cents >= 50000 && item.cents <= 80000);
  }
  return items;
}

// Rebuild TC01 preconditions for other cases in independent sessions.
async function openResults(page) {
  await page.goto('/products.html?category=laptops&ram=16&storage=512&minPrice=500&maxPrice=800');
  return filtered(page);
}

async function search(page, query) {
  await page.fill(searchBox, query);
  await page.press(searchBox, 'Enter');
  await page.waitForURL(url => url.searchParams.get('q') === query);
}

async function checkProduct(page, product) {
  const sku = await read(page, '#pdp-sku');
  const price = await read(page, '#pdp-price');
  assert(sku.includes(product.sku));
  assert.equal(cents(price), product.cents);
  return { sku, price };
}

async function addOne(page) {
  await page.fill(quantity, '1');
  await page.click('#pdp-add-btn');
  const message = await read(page, '#pdp-feedback-text');
  assert.match(message, /προστέθηκε στο καλάθι/);
  const badge = await read(page, '#header-cart-count');
  assert.equal(badge, '1');
  return { message, badge };
}

async function seedLenovo(page) {
  await page.goto('/product.html?id=2');
  await checkProduct(page, lenovo);
  assert.equal(await read(page, '#header-cart-count'), '0');
  await addOne(page);
}

async function cart(page, product, units = 1) {
  await page.locator('.qty-input').filter({ hasText: String(units) }).waitFor();
  const rows = await page.locator('.cart-item-card').count();
  const name = await read(page, '.cart-item-title a');
  const quantity = await read(page, '.qty-input');
  const unitPrice = await read(page, '.cart-item-unit-price');
  const total = await read(page, '#summary-total');
  assert.equal(rows, 1);
  assert(name.startsWith(product.name));
  assert.equal(await page.getAttribute('.cart-item-title a', 'href'), '/product.html?id=' + product.id);
  assert.equal(Number(quantity), units);
  assert.equal(cents(unitPrice), product.cents);
  assert.equal(cents(total), product.cents * units);
  assert.equal(await read(page, '#header-cart-count'), String(units));
  return { rows, name, quantity, unitPrice, total };
}

async function emptyCart(page) {
  const message = await read(page, '#cart-empty h2');
  const badge = await read(page, '#header-cart-count');
  assert.match(message, /άδειο/);
  assert.equal(await page.locator('.cart-item-card').count(), 0);
  assert.equal(badge, '0');
  return { message, badge };
}

// Each step returns the observations collected from the live page.
const flows = [
  async function TC01(page, step) {
    await page.goto('/');
    await step(async () => {
      await page.click('#hero-laptops');
      const items = await catalog(page, 9);
      assert.equal(await page.inputValue('#filter-category-select'), 'laptops');
      return { laptops: items.length, ids: ids(items) };
    });
    await step(async () => {
      if (await page.isVisible('#toggle-filters-btn')) await page.click('#toggle-filters-btn');
      await page.check(ram);
      const items = await catalog(page, 7);
      assert(await page.isChecked(ram));
      assert(items.every(item => /16 GB RAM/.test(item.specs)));
      return { ramGB: 16, count: items.length, ids: ids(items) };
    });
    await step(async () => {
      await page.check(ssd);
      const items = await catalog(page, 6);
      assert(await page.isChecked(ssd));
      assert(items.every(item => /16 GB RAM.*512 GB SSD/.test(item.specs)));
      return { ssdGB: 512, count: items.length, ids: ids(items) };
    });
    await step(async () => {
      await page.fill('#price-min', '500');
      await page.fill('#price-max', '800');
      await page.waitForURL(url => url.searchParams.get('maxPrice') === '800');
      const items = await catalog(page, 5);
      return { count: items.length, ids: ids(items) };
    });
    await step(() => filtered(page));
  },

  async function TC02(page, step) {
    await filtered(page);
    assert.equal(await read(page, '#header-cart-count'), '0');
    await step(async () => {
      const item = page.locator(grid).filter({ hasText: /Lenovo V15 G4 AMN.*Ryzen 5/ });
      assert.equal(cents(await item.locator('.product-price').innerText()), lenovo.cents);
      await item.locator('.product-card-title a').click();
      return checkProduct(page, lenovo);
    });
    await step(async () => {
      await page.click('a[href="#specs-heading"]');
      await page.waitForURL(url => url.hash === '#specs-heading');
      const specs = await read(page, '#pdp-specs-tbody');
      const memory = specs.split('\n').find(line => line.startsWith('Μνήμη RAM'));
      const storage = specs.split('\n').find(line => line.startsWith('Αποθήκευση'));
      assert.match(memory, /16 GB/);
      assert.match(storage, /512 GB.*SSD/);
      return { memory, storage };
    });
    await step(() => addOne(page));
  },

  async function TC03(page, step) {
    const status = page.getByRole('status').and(page.locator('#cart-feedback-text'));
    async function announcement(pattern) {
      // The empty live region must already be in the accessibility tree.
      assert.equal(await status.count(), 1, 'missing persistent cart status');
      const message = await status.innerText();
      assert.match(message, pattern);
      return message;
    }
    await step(async () => {
      await page.click('#header-cart-link');
      const initial = await cart(page, lenovo);
      await announcement(/^$/);
      return initial;
    });
    await step(async () => {
      await page.click('.qty-btn--inc');
      return { ...await cart(page, lenovo, 2), message: await announcement(/Ποσότητα 2.*Σύνολο καλαθιού/) };
    });
    await step(async () => {
      await page.reload();
      return cart(page, lenovo, 2);
    });
    await step(async () => {
      await page.click('.btn-danger-outline');
      return { ...await emptyCart(page), message: await announcement(/Αφαιρέθηκε.*Το καλάθι είναι άδειο/) };
    });
    await step(async () => {
      await page.click('#cart-empty a');
      const items = await catalog(page, 54);
      assert.equal(new URL(page.url()).pathname, '/products.html');
      return { path: '/products.html', count: items.length };
    });
  },

  async function TC04(page, step) {
    await openResults(page);
    await step(async () => {
      await page.getByRole('button', { name: /Αφαίρεση φίλτρου Τιμή/ }).click();
      const items = await catalog(page, 6);
      const restored = items.find(i => i.name.startsWith('Lenovo') && i.cents === 49990);
      assert(restored);
      return { count: items.length, restored };
    });
    await step(async () => {
      await page.reload();
      const items = await catalog(page, 6);
      await checkFilters(page, false);
      return { query: new URL(page.url()).search, ids: ids(items) };
    });
  },

  async function TC05(page, step) {
    await openResults(page);
    for (const direction of ['asc', 'desc']) {
      await step(async () => {
        await page.selectOption('#desktop-sort-select', 'price-' + direction);
        const items = await filtered(page);
        const order = items.map(item => item.cents);
        const sorted = [...order].sort((a, b) => direction === 'asc' ? a - b : b - a);
        assert.deepEqual(order, sorted);
        const [first, last] = direction === 'asc' ? [items[0], items.at(-1)] : [items.at(-1), items[0]];
        assert.equal(first.name, asus.name);
        assert.equal(first.cents, asus.cents);
        assert.match(last.name, /^Dell/);
        assert.equal(last.cents, 72900);
        return { direction, order: items.map(({ name, cents }) => ({ name, cents })) };
      });
    }
  },

  async function TC06(page, step) {
    await page.goto('/');
    let first;
    for (const query of ['laptop 16GB', '16 GB ΦΟΡΗΤΟΣ']) {
      await step(async () => {
        await search(page, query);
        const items = await catalog(page, 7);
        assert(items.every(item => /16 GB RAM/.test(item.specs)));
        assert.deepEqual(ids(items), first || [1, 2, 3, 4, 5, 7, 35]);
        first = ids(items);
        return { query, ids: first };
      });
    }
    await step(async () => {
      await search(page, 'per.924205');
      const [item] = await catalog(page, 1);
      assert.equal(item.name, lenovo.name);
      assert.equal(item.id, lenovo.id);
      assert.equal(item.cents, lenovo.cents);
      return item;
    });
  },

  async function TC07(page, step) {
    await openResults(page);
    await step(async () => {
      await page.fill('#price-min', '900');
      const error = await read(page, '#price-error-text');
      assert.equal(await page.inputValue('#price-max'), '800');
      assert.match(error, /ελάχιστη τιμή δεν μπορεί να υπερβαίνει τη μέγιστη/);
      return { error };
    });
    await step(async () => {
      await page.fill('#price-min', '500');
      const items = await filtered(page);
      assert(await page.isHidden('#price-error'));
      return { errorVisible: false, ids: ids(items) };
    });
  },

  async function TC08(page, step) {
    await page.goto('/');
    await step(async () => {
      await search(page, 'zzznoitem2027');
      const message = await read(page, '#catalog-empty h2');
      const advice = await read(page, '#catalog-empty p');
      assert.match(message, /Δεν βρέθηκαν προϊόντα/);
      assert.match(advice, /Έλεγξε την ορθογραφία/);
      return { message, advice };
    });
    await step(async () => {
      await page.click('#empty-clear-btn');
      const items = await catalog(page, 54);
      const query = await page.inputValue(searchBox);
      assert.equal(query, '');
      assert.equal(new URL(page.url()).search, '');
      return { query, count: items.length };
    });
  },

  async function TC09(page, step) {
    await page.goto('/product.html?id=2');
    await checkProduct(page, lenovo);
    assert.equal(await read(page, '#header-cart-count'), '0');
    let posts = 0;
    page.on('request', req => {
      if (req.method() === 'POST' && req.url().endsWith('/api/cart/items')) posts++;
    });
    await step(async () => {
      await page.fill(quantity, '0');
      const error = await read(page, '#qty-error');
      assert.match(error, /ακέραια ποσότητα από 1 έως 8/);
      return { error };
    });
    await step(async () => {
      await page.click('#pdp-add-btn');
      const error = await read(page, '#qty-error');
      assert.match(error, /ακέραια ποσότητα από 1 έως 8/);
      const badge = await read(page, '#header-cart-count');
      assert.equal(badge, '0');
      assert.equal(posts, 0);
      return { error, badge, posts };
    });
    await step(async () => {
      const confirmation = await addOne(page);
      assert(await page.isHidden('#qty-error'));
      assert.equal(posts, 1);
      await page.click('#header-cart-link');
      return { ...confirmation, cart: await cart(page, lenovo) };
    });
  },

  async function TC10(page, step) {
    await seedLenovo(page);
    await page.reload();
    await checkProduct(page, lenovo);
    await page.locator('#header-cart-count').filter({ hasText: '1' }).waitFor();
    await step(async () => {
      await page.fill(quantity, '8');
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/cart/items')),
        page.click('#pdp-add-btn')
      ]);
      const status = response.status();
      const error = await read(page, '#pdp-error-text');
      assert.equal(status, 409);
      assert.match(error, /Δεν υπάρχει επαρκές απόθεμα.*8/);
      return { status, error };
    });
    await step(async () => {
      await page.click('#header-cart-link');
      return cart(page, lenovo);
    });
  },

  async function TC11(page, step, browser) {
    // A temporary regular Chrome profile and a separate incognito window.
    await seedLenovo(page);
    await page.click('#header-cart-link');
    await cart(page, lenovo);
    const incognito = await browser.newContext(settings);
    try {
      const second = await incognito.newPage();
      second.setDefaultTimeout(8000);
      await step(async () => {
        assert.deepEqual(await incognito.cookies(), []);
        await second.goto('/cart.html');
        return emptyCart(second);
      });
      await step(async () => {
        await second.goto('/product.html?id=4');
        await checkProduct(second, asus);
        await addOne(second);
        await second.click('#header-cart-link');
        return cart(second, asus);
      });
      await step(async () => {
        await second.click('.btn-danger-outline');
        const empty = await emptyCart(second);
        const undo = await read(second, '#undo-remove');
        assert.match(undo, /Αναίρεση/);
        return { ...empty, undo };
      });
      await step(async () => {
        await second.click('#undo-remove');
        return cart(second, asus);
      });
      await step(async () => {
        await page.reload();
        return cart(page, lenovo);
      });
    } finally {
      await incognito.close();
    }
  }
];

async function main() {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const regular = await chromium.launchPersistentContext('', { ...settings, channel: 'chrome', headless: true });
  const browser = regular.browser();
  const journey = await browser.newContext(settings);
  const journeyPage = await journey.newPage();
  const report = {
    started: new Date().toISOString(), origin: new URL(baseURL).origin,
    browser: 'Chrome ' + browser.version(), headless: true, playwright: require('playwright/package.json').version,
    viewport, cases: []
  };
  try {
    for (const flow of flows) {
      const source = cases.find(item => item.title.startsWith(flow.name + ' -'));
      const result = { id: 'DIT2027-' + source.id, title: source.title, preconditions: source.preconditions, steps: [] };
      report.cases.push(result);
      // Keep the same tab and basket across T1–T3. TC11 needs both a regular and a private context.
      const linked = ['TC01', 'TC02', 'TC03'].includes(flow.name);
      const context = linked ? journey : flow.name === 'TC11' ? regular : await browser.newContext(settings);
      const page = linked ? journeyPage : await context.newPage();
      page.setDefaultTimeout(8000);
      const start = Date.now();
      async function step(run) {
        const { position, action, expected_result } = source.steps[result.steps.length];
        const record = { position, action, expected: expected_result, status: 'failed' };
        result.steps.push(record);
        record.observed = await run();
        record.status = 'passed';
      }
      try {
        await flow(page, step, browser);
        assert.equal(result.steps.length, source.steps.length);
        result.status = 'passed';
      } catch (error) {
        result.status = 'failed';
        result.error = error.message;
        for (const { position, action, expected_result } of source.steps.slice(result.steps.length)) {
          result.steps.push({ position, action, expected: expected_result, status: 'skipped' });
        }
        process.exitCode = 1;
      } finally {
        result.durationMs = Date.now() - start;
        console.log(flow.name, result.status, result.steps.length, result.error || '');
        if (context !== regular && !linked) await context.close();
      }
    }
  } finally {
    report.finished = new Date().toISOString();
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
    await journey.close();
    await regular.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
