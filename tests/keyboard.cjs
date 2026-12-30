// With a seeded Flask server running, execute "node tests/keyboard.cjs".
// BASE_URL, OUT and ENGINE (chrome, msedge or chromium) are optional.
// To include the DOM-based reader, set GUIDE_ROOT to a separate npm prefix
// containing @guidepup/virtual-screen-reader@0.33.0 and esbuild@0.28.2.
// npm install --prefix tmp/reader @guidepup/virtual-screen-reader@0.33.0 esbuild@0.28.2
// GUIDE_ROOT=tmp/reader OUT=evidence/new node tests/keyboard.cjs
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const out = process.env.OUT || 'test-results';
const engine = process.env.ENGINE || 'chrome';

function virtualReader() {
  if (!process.env.GUIDE_ROOT) return null;
  const root = path.resolve(process.env.GUIDE_ROOT);
  const name = '@guidepup/virtual-screen-reader';
  const {version} = require(path.join(root, 'node_modules', name, 'package.json'));
  const esbuild = require(path.join(root, 'node_modules', 'esbuild'));
  const cached = path.join(root, 'reader.bundle.js');
  const source = fs.existsSync(cached) ? fs.readFileSync(cached,'utf8') : esbuild.buildSync({
    stdin: {
      resolveDir: root,
      contents: 'import {virtual} from "@guidepup/virtual-screen-reader"; window.readVirtual = virtual;',
    },
    define: {'process.env.NODE_ENV': '"production"'},
    bundle: true, platform: 'browser', write: false,
  }).outputFiles[0].text;

  const evidence = {
    tool: name, version,
    scope: 'Αυτόματη προσομοίωση ανάγνωσης επιλεγμένων περιοχών DOM. Δεν αντικαθιστά ακρόαση με NVDA ή VoiceOver.',
    settings: {width: 360, height: 780, locale: 'el-GR'},
    samples: [],
  };

  async function capture(page, state, selector, phrases) {
    if (page.viewportSize().width !== evidence.settings.width) return;
    if (!await page.evaluate(() => Boolean(window.readVirtual))) {
      await page.addScriptTag({content: source});
    }
    const result = await page.evaluate(async selector => {
      const reader = window.readVirtual;
      const container = document.querySelector(selector);
      const before = document.activeElement;
      await reader.start({container});
      try {
        // When a subtree is used as the root, Guidepup wraps at its end.
        const first = await reader.lastSpokenPhrase();
        for (let i = 0; i < 160; i++) {
          await reader.next();
          const phrase = await reader.lastSpokenPhrase();
          if (phrase === 'end of document' || phrase === first) break;
        }
        const log = await reader.spokenPhraseLog();
        if (log.length > 1 && log.at(-1) === log[0]) log.pop();
        return log.map(text => text.replace(/\s+/g, ' ').trim());
      } finally {
        await reader.stop();
        if (before !== document.activeElement) throw new Error('Reader affected keyboard focus');
      }
    }, selector);

    const spoken = result.join(' ');
    const checks = phrases.map(text => ({text, found: spoken.includes(text)}));
    const sample = {state, selector, checks, readings: result};
    if (state === 'filters') {
      // Separate a simulator limitation from an actual unchecked DOM/AX node.
      const client = await page.context().newCDPSession(page);
      const {nodes} = await client.send('Accessibility.getFullAXTree');
      await client.detach();
      const boxes = nodes.filter(n => n.role?.value === 'checkbox');
      sample.crossCheck = [];
      for (const label of ['16 GB','512 GB SSD']) {
        const control = page.getByRole('checkbox', {name: label, exact: true});
        const dom = await control.isChecked();
        const node = boxes.find(n => n.name.value === label);
        const chromeAX = node?.properties.find(p => p.name === 'checked')?.value.value;
        const virtual = result.find(text => text.startsWith('checkbox, ' + label + ','));
        sample.crossCheck.push({label, dom, chromeAX, virtual});
        assert.equal(dom, true);
        assert.equal(chromeAX, 'true');
      }
      if (sample.crossCheck.some(entry => !entry.virtual || entry.virtual.includes('not checked'))) {
        sample.caution = 'Το Guidepup δεν αποδίδει με ακρίβεια τη δυναμική κατάσταση των επιλογών. Το DOM και το δέντρο προσβασιμότητας του Chrome τις εμφανίζουν επιλεγμένες. Χρειάζεται έλεγχος με πραγματικό αναγνώστη οθόνης.';
      }
    }
    evidence.samples.push(sample);
  }

  return {capture, evidence};
}

async function exercise(browser, width, height, reader) {
  const ctx = await browser.newContext({viewport:{width, height}, locale:'el-GR'});
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const trace = [];
  const step = (action, value) => trace.push({action,value});
  const key = value => {
    if (value !== 'Tab' && value !== 'Shift+Tab') step('key', value);
    return page.keyboard.press(value);
  };
  const wait = selector => page.locator(selector).first().waitFor({state:'visible'});
  const capture = (...args) => reader?.capture(page, ...args);
  const match = selector => page.evaluate(s => document.activeElement.matches(s), selector);

  async function focused(selector) {
    assert(await match(selector), 'Expected keyboard focus on ' + selector);
    const visible = await page.evaluate(() => {
      const el = document.activeElement;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.bottom > 0 && box.top < innerHeight && box.left < innerWidth && box.right > 0 &&
        style.visibility === 'visible' && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
    });
    assert(visible, 'Focus must be visible on ' + selector);
    step('focus', selector);
  }

  // Only physical keystrokes advance focus. A finite limit catches keyboard traps.
  async function tabTo(selector, backwards=false) {
    const direction = backwards ? 'Shift+Tab' : 'Tab';
    let count = 0;
    while (!await match(selector) && count < 80) {
      await key(direction);
      count++;
    }
    step(direction, count);
    await focused(selector);
  }

  try {
    await page.goto(base + '/');
    await wait('#home-categories-grid a');
    await page.evaluate(() => document.fonts.ready);
    await capture('home', '.site-header', ['Αναζήτηση προϊόντων', 'Καλάθι', 'Κατηγορίες', 'Laptops']);
    await tabTo('.skip-link');
    assert.equal(trace[0].value, 1, 'Skip link must be the first tab stop');
    await key('Enter');
    await focused('#main-content');
    await tabTo('#nav-categories-toggle', true);
    await key('Space');
    await focused('#categories-drawer-close');
    await key('Escape');
    assert(await page.locator('#categories-drawer').isHidden());
    await focused('#nav-categories-toggle');
    await tabTo('#nav-laptops');
    await key('Enter');
    await wait('#products-grid .product-card');
    await page.evaluate(() => document.fonts.ready);
    const mobile = await page.locator('#toggle-filters-btn').isVisible();
    if (mobile) {
      await tabTo('#toggle-filters-btn');
      await key('Enter');
      await focused('#clear-filters-btn');
      await key('Escape');
      await focused('#toggle-filters-btn');
      await key('Space');
      await focused('#clear-filters-btn');
    }
    for (const [group, value] of [['ram', '16'], ['storage','512']]) {
      const selector = `input[name="${group}"][value="${value}"]`;
      await tabTo(selector);
      const response = page.waitForResponse(r => r.url().includes('/api/products?') &&
        new URL(r.url()).searchParams.get(group) === value);
      await key('Space');
      assert.equal((await response).status(), 200);
      await wait('#products-grid .product-card');
      assert(await page.locator(selector).isChecked());
      await focused(selector);
      step(group, value);
    }

    await tabTo('#price-min');
    await page.keyboard.type('500');
    await tabTo('#price-max');
    await page.keyboard.type('800');
    await page.waitForFunction(() => {
      const params = new URLSearchParams(location.search);
      return params.get('minPrice') === '500' && params.get('maxPrice') === '800'
        && !document.getElementById('products-grid').hidden;
    });
    await capture('filters', '#filters-sidebar', ['16 GB','512 GB','Από (€)','Έως (€)']);
    if (mobile) {
      await tabTo('#show-results-btn');
      await key('Enter');
      await focused('#catalog-results');
    }
    const ids = await page.locator('#products-grid .product-card-title a').evaluateAll(links =>
      links.map(a => Number(new URL(a.href).searchParams.get('id'))).sort((a,b) => a-b));
    assert.deepEqual(ids, [2,3,4,5,35]);
    step('products within 500–800 EUR', ids);

    await tabTo('.product-card-title a[href="/product.html?id=2"]');
    await key('Enter');
    await wait('#pdp-add-btn');
    await page.evaluate(() => document.fonts.ready);
    const specs = await page.locator('#pdp-specs-tbody').innerText();
    assert.match(specs, /16\s*GB/i);
    assert.match(specs, /512\s*GB/i);
    await capture('product', '.pdp-info', ['16 GB', '512 GB', 'Ποσότητα προϊόντος','Προσθήκη στο καλάθι']);
    await tabTo('a[href="#specs-heading"]');
    await key('Enter');
    await focused('#specs-heading');
    await tabTo('.specs-section a[href="#pdp-purchase"]');
    await key('Enter');
    await focused('#pdp-purchase');
    await tabTo('#pdp-add-btn');
    await key('Enter');
    await wait('#pdp-feedback');
    await focused('#pdp-feedback');
    await capture('added', '#pdp-feedback', ['προστέθηκε στο καλάθι', 'Μετάβαση στο καλάθι']);
    await tabTo('#pdp-feedback a');
    await key('Enter');
    await wait('.cart-item-card');
    await page.evaluate(() => document.fonts.ready);
    const qty = async () => Number(await page.locator('.cart-item-card .qty-input').textContent());
    const cents = async () => Number((await page.locator('#summary-total').textContent()).replace(/\D/g, ''));
    assert.equal(await qty(), 1);
    assert.equal(await cents(), 68900);
    step('single item, cents', await cents());
    await tabTo('.qty-btn--inc');
    await key('Space');
    await page.waitForFunction(() => document.querySelector('.qty-input')?.textContent === '2');
    await focused('.qty-btn--inc');
    assert.equal(await cents(), 137800);
    step('two items, cents', await cents());
    await capture('cart', '#cart-content', ['Μείωση ποσότητας','Αύξηση ποσότητας','Τιμή μονάδας','Αφαίρεση','Σύνολο']);
    await tabTo('.btn-danger-outline');
    await key('Enter');
    await wait('#cart-empty');
    await focused('#undo-remove');
    assert.equal(await page.locator('.cart-item-card').count(), 0);
    await capture('empty', '#main-content', ['Αναίρεση','άδειο','Συνέχεια αγορών']);
    await key('Enter');
    await wait('.cart-item-card');
    await focused('.cart-item-title a');
    assert.equal(await qty(), 2);
    assert.equal(await cents(), 137800);
    step('undo, cents', await cents());
    await tabTo('.btn-danger-outline');
    await key('Space');
    await wait('#cart-empty');
    await focused('#undo-remove');
    assert.equal(await page.locator('#header-cart-count').textContent(), '0');
    assert.deepEqual(errors, []);
    step('final cart quantity', 0);
    return {width, height, trace, result:'pass'};
  } catch (error) {
    console.error({width, stage:trace.at(-1),errors});
    throw error;
  } finally {
    await ctx.close();
  }
}

(async () => {
  const reader = virtualReader();
  const browser = await chromium.launch({channel:engine,headless:true});
  const report = {
    engine, version: browser.version(), playwright:require('playwright/package.json').version,
    keys:['Tab','Shift+Tab','Space','Escape','Enter','0–9'], locale:'el-GR', runs:[],
  };
  try {
    for (const viewport of [[360,780],[1440,900]]) {
      report.runs.push(await exercise(browser,...viewport,reader));
      console.log('Keyboard flow passed at', viewport.join(' × '));
    }
    fs.mkdirSync(out,{recursive:true});
    const save = (name,data) => fs.writeFileSync(path.join(out,name),JSON.stringify(data,null,2)+'\n');
    save('keyboard.json',report);
    if (reader) {
      save('reader.json',reader.evidence);
      for (const sample of reader.evidence.samples) {
        console.log(sample.state, 'expected text not spoken:', sample.checks.filter(c=>!c.found).map(c=>c.text));
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode=1; });

