// Check the live-region content separately from the actual NVDA speech test.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [360, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
      await page.goto(base + '/products.html?category=laptops&ram=16&storage=512');
      const counter = page.locator('.results-count-text:visible');
      await counter.filter({ hasText: '6 προϊόντα' }).waitFor();
      if (width === 360) await page.click('#toggle-filters-btn');
      await page.fill('#price-min', '500');
      await counter.filter({ hasText: '5 προϊόντα. Τιμή από 500 ευρώ.' }).waitFor();
      await page.fill('#price-max', '800');
      await counter.filter({ hasText: '5 προϊόντα. Τιμή από 500 ευρώ έως 800 ευρώ.' }).waitFor();
      assert.equal(await counter.getAttribute('aria-live'), 'polite');
      assert.equal(await counter.getAttribute('aria-atomic'), 'true');
      console.log('PASS', width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
