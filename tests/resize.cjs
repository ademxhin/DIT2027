// Run against the seeded local app. Example: BASE_URL=http://127.0.0.1:3000 node tests/resize.cjs
const fs = require('node:fs');
const { chromium } = require('playwright');

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:3000';
const out = process.env.OUT || 'test-results';
const viewports = [
  [320, 640], [360, 800], [369, 800], [370, 800], [371, 800], [390, 844],
  [524, 844], [525, 844], [526, 844], [568, 320], [698, 850], [699, 850], [700, 850],
  [768, 1024], [1024, 768], [768, 1024], [820, 1180], [898, 900], [899, 900],
  [900, 900], [901, 900], [1119, 720], [1120, 720], [1121, 720], [1280, 720],
  [1366, 768], [1440, 900], [1920, 1080], [2560, 1440],
];
const pages = {
  home: ['/', '#hero-laptops', '.category-card-main'],
  results: ['/products.html?category=laptops&ram=16&storage=512&minPrice=500&maxPrice=800',
    '#active-filters-bar', '.product-card-title a'],
  product: ['/product.html?id=2', '#pdp-add-btn', '#pdp-specs-tbody tr'],
  cart: ['/cart.html', '.qty-btn--inc', '#summary-total'],
};
const spacing = `
  * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }
  p { margin-bottom: 2em !important; }
`;
const report = {
  viewports, pages: Object.keys(pages),
  checks: ['page width', 'visible controls inside page edges', 'clipped control text',
    'key content and quantities', 'forced-colors media state', 'focus outline'],
  textSpacing: spacing.trim(), runs: [], bugs: [],
};

function inspect({ name, required, mode }) {
  const issues = [];
  const width = document.documentElement.clientWidth;
  const overflow = document.documentElement.scrollWidth - width;
  if (overflow > 0) issues.push('overflow ' + overflow);
  if (matchMedia('(forced-colors: active)').matches !== (mode === 'forcedColors'))
    issues.push('unexpected forced-colors mode');
  if (mode === 'textSpacing') {
    const s = getComputedStyle(document.querySelector('h1'));
    if (Math.abs(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) - .12) > .001)
      issues.push('spacing override not applied');
  }
  for (const selector of required) {
    if (!document.querySelector(selector)?.getClientRects().length) issues.push('hidden ' + selector);
  }
  if (name === 'results') {
    const results = Array.from(document.querySelectorAll('.product-card-title a'),
      a => Number(new URL(a.href).searchParams.get('id'))).sort((a, b) => a - b);
    if (results.join() !== '2,3,4,5,35') issues.push('changed results');
    if (document.querySelector('#price-min').value !== '500' ||
        document.querySelector('#price-max').value !== '800') issues.push('changed price range');
  }
  if (name === 'cart' && document.querySelector('#summary-total').innerText.replace(/\D/g, '') !== '137800')
    issues.push('cart price');
  for (const el of document.querySelectorAll('a,button,input,select,summary,h1,h2,h3,th,td')) {
    if (el.matches('.skip-link,.sr-only') || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    const label = el.id || el.className || el.tagName;
    if (r.left < -1 || r.right > width + 1) issues.push('horizontal bounds ' + label);
    const style = getComputedStyle(el);
    if (el.matches('input,select')) continue; // Native fields may scroll their value.
    if ((['clip', 'hidden'].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 1) ||
        (['clip', 'hidden'].includes(style.overflowY) && el.scrollHeight > el.clientHeight + 1))
      issues.push('clipped ' + label);
  }
  const focused = document.activeElement;
  const style = getComputedStyle(focused);
  if (focused.id !== 'header-search-input' || !parseFloat(style.outlineWidth))
    issues.push('search focus outline');
  return { issues, overflow };
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  report.browser = 'Chrome ' + browser.version();
  try {
    const context = await browser.newContext({ baseURL, locale: 'el-GR', reducedMotion: 'reduce' });
    const seed = await context.request.post('/api/cart/items', { data: { productId: 2, quantity: 2 } });
    if (seed.status() !== 201) throw Error('Isolated cart setup failed');
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => report.bugs.push(e.message));
    for (const [name, [url, ...required]] of Object.entries(pages)) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(url);
      for (const selector of required) await page.locator(selector).first().waitFor();
      if (name === 'results') await page.locator('#toggle-filters-btn').click();
      await page.evaluate(() => document.fonts.ready);
      for (const mode of ['normal', 'textSpacing', 'forcedColors']) {
        const sheet = mode === 'textSpacing' ? await page.addStyleTag({ content: spacing }) : null;
        await page.emulateMedia({ forcedColors: mode === 'forcedColors' ? 'active' : 'none' });
        await page.locator('#header-search-input').focus();
        const run = { name, mode, count: 0, maxHorizontalOverflow: 0 };
        report.runs.push(run);
        for (const [width, height] of viewports) {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
          const { issues, overflow } = await page.evaluate(inspect, { name, required, mode });
          run.count++;
          run.maxHorizontalOverflow = Math.max(run.maxHorizontalOverflow, overflow);
          if (issues.length) report.bugs.push({ name, mode, width, height, issues });
        }
        if (sheet) await sheet.evaluate(el => el.remove());
      }
      await page.emulateMedia({ forcedColors: 'none' });
    }
    await context.close();
  } finally {
    await browser.close();
  }
  report.checkpoints = report.runs.reduce((n, r) => n + r.count, 0);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(out + '/resize.json', JSON.stringify(report, null, 2) + '\n');
  console.log(report.checkpoints, 'checkpoints;', report.bugs.length, 'issues', report.bugs.slice(0, 5));
  if (report.bugs.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
