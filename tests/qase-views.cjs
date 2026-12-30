// TC12–15 from docs/qase/cases.csv. Run against a seeded server with node tests/qase-views.cjs.
// Only a temporary headless Chrome profile is used for the native zoom control.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const cases = require('../docs/qase/DIT2027-2026-12-30.json').suites[0].cases;

const base = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const out = process.env.OUT || 'test-results/qase';
const ram = '[name=ram][value="16"]';
const storage = '[name=storage][value="512"]';
const cards = '#products-grid .product-card';
const lenovo = '.product-card-title a[href="/product.html?id=2"]';
const cents = text => Number(text.replace(/\D/g, ''));

// At native 200% inspect text fragments and controls throughout the scrollable document.
// Use hit tests at their centres to detect overlaps, including below the initial fold.
function inspectZoom() {
  const originalY = scrollY, boxes = [], issues = [];
  function add(element, r) {
    if (!r.width || !r.height) return;
    const name = element.id || element.className || element.localName;
    if (r.left < -1 || r.right > document.documentElement.clientWidth + 1) issues.push('width ' + name);
    boxes.push({element, name, x:r.left + r.width/2, y:scrollY + r.top + r.height/2});
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node; (node = walker.nextNode());) {
    const el = node.parentElement;
    if (!node.textContent.trim() || el.closest('.sr-only, .skip-link, select, script, style, [hidden]')) continue;
    // Chrome can expose rectangles for the contents of a collapsed <details>.
    if (el.closest('details:not([open])') && !el.closest('summary')) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) add(el, rect);
  }
  for (const el of document.querySelectorAll('button, input, select, a:not(.skip-link)')) {
    for (const rect of el.getClientRects()) add(el,rect);
  }
  // Overlap viewport slices so the last fractional pixel at 200% is never a hit-test target.
  for (let y=0; y<document.documentElement.scrollHeight; y+=innerHeight-8) {
    window.scrollTo(0,y);
    for (const box of boxes) {
      if (box.tested || box.y < scrollY || box.y >= scrollY+innerHeight-4) continue;
      box.tested = true;
      const front = document.elementFromPoint(box.x, box.y-scrollY);
      if (!box.element.contains(front)) issues.push(box.name + ' under ' + (front?.className || front?.localName));
    }
  }
  window.scrollTo(0,originalY);
  return {fragments:boxes.length, missed:boxes.filter(b=>!b.tested).length, issues:[...new Set(issues)]};
}

async function exercise(ctx, result, page, id, source) {
  const keyboard = id === 'TC12', zoom = id === 'TC13';
  const phone = id === 'TC14', tablet = id === 'TC15';
  const errors = [];
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {if (r.status()>=400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);});
  const find = selector => page.locator(selector);
  const visible = selector => find(selector).first().waitFor({state:'visible'});
  const key = value => page.keyboard.press(value);
  const counter = async n => page.waitForFunction(n => document.querySelector('#header-cart-count').textContent === String(n), n);
  const viewport = () => page.evaluate(() => ({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));
  const session = async () => (await ctx.cookies(base)).find(c=>c.name==='eshop_session')?.value;
  const step = observed => {
    const {position, action, expected_result} = source.steps[result.steps.length];
    result.steps.push({position, action, expected:expected_result, status:'passed', observed});
  };
  const resize = async (width,height) => {
    await page.setViewportSize({width,height});
    assert.deepEqual(await viewport(),{width,height,dpr:1});
  };
  async function layout(name) {
    await page.evaluate(() => document.fonts.ready);
    const state = {name,...await viewport(), overflow:await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)};
    result.layout.push(state);
    assert.equal(state.overflow,0,name);
    if (zoom && state.dpr === 2) {
      const check = await page.evaluate(inspectZoom);
      state.checkedFragments = check.fragments;
      assert(check.fragments>0);
      assert.equal(check.missed,0,name);
      assert.deepEqual(check.issues,[],name+': '+check.issues.join(', '));
    }
  }
  async function focused(selector) {
    const checked = await page.evaluate(s=>{
      const el = document.activeElement, r = el.getBoundingClientRect(), css=getComputedStyle(el);
      return el.matches(s) && r.bottom > 0 && r.top < innerHeight && r.left < innerWidth && r.right > 0 &&
        css.visibility==='visible' && css.outlineStyle!=='none' && parseFloat(css.outlineWidth)>=2;
    },selector);
    assert(checked,'Visible focus expected on '+selector);
    result.focus.push(selector);
  }
  async function tabTo(selector, backwards=false) {
    for(let n=0;n<80;n++){
      if (await page.evaluate(s=>document.activeElement.matches(s),selector)) return focused(selector);
      await key(backwards?'Shift+Tab':'Tab');
    }
    throw Error('Cannot reach '+selector);
  }
  async function activate(selector, activation='Enter') {
    if(keyboard) {
      await tabTo(selector);
      await key(activation);
    } else if (phone) await find(selector).tap();
    else await find(selector).click();
  }
  async function type(selector,value) {
    if(keyboard) {
      await tabTo(selector);
      await page.keyboard.type(value);
    } else await find(selector).fill(value);
  }
  async function count(n) {
    await page.waitForFunction(([s,n])=>document.querySelectorAll(s).length === n &&
      !document.getElementById('products-grid').hidden,[cards,n]);
    result.counts.push(n);
  }
  async function results() {
    const products = await find(cards+':visible').evaluateAll(nodes=>nodes.map(el=>({
      id:Number(new URL(el.querySelector('.product-card-title a').href).searchParams.get('id')),
      specs:el.querySelector('.product-summary-text').innerText,
      price:el.querySelector('.product-price').innerText
    })).sort((a,b)=>a.id-b.id));
    assert.deepEqual(products.map(p=>p.id),[2,3,4,5,35]);
    for (const p of products) {
      assert.match(p.specs,/16 GB RAM.*512 GB SSD/);
      assert(cents(p.price)>=50000 && cents(p.price)<=80000);
    }
    assert.equal(cents(products[0].price),68900);
    result.pricesCents = products.map(p=>cents(p.price));
    const chips = (await find('.filter-chip:visible').allInnerTexts()).join(' ');
    assert.match(chips,/16 GB/);
    assert.match(chips,/512 GB/);
    assert.match(chips,/500.*800/);
  }
  async function cart(qty) {
    await page.waitForFunction(n=>document.querySelector('.cart-item-card .qty-input')?.textContent === String(n),qty);
    await counter(qty);
    assert.equal(await find('.cart-item-card').count(),1);
    assert.match(await find('.cart-item-title').innerText(),/Lenovo V15 G4 AMN/i);
    assert.equal(cents(await find('.cart-item-unit-price').innerText()),68900);
    const totalCents = cents(await find('#summary-total').innerText());
    assert.equal(totalCents,qty*68900);
    result.cart.push({qty,totalCents});
    await layout('cart '+qty);
  }
  async function empty() {
    await visible('#cart-empty');
    await counter(0);
    assert.equal(await find('.cart-item-card').count(),0);
    result.cart.push({qty:0});
    await layout('empty');
  }
  await page.goto(base+'/');
  await visible('#home-categories-grid a');
  await counter(0);
  await layout('home');
  let settings, sid;
  if(keyboard) {
    result.focus = [];
    await key('Tab');
    await focused('.skip-link');
    await key('Enter');
    await focused('#main-content');
    step('Tab → skip link → Enter → main');
    await tabTo('#nav-categories-toggle',true);
    await key('Enter');
    await visible('#categories-drawer');
    await focused('#categories-drawer-close');
    step('Shift+Tab → Categories → Enter → close button inside drawer');
    await key('Escape');
    assert(await find('#categories-drawer').isHidden());
    await focused('#nav-categories-toggle');
    step('Escape closed drawer and restored focus');
  }
  if(zoom) {
    sid = await session();
    assert(sid);
    assert(result.layout[0].width>=1280 && result.layout[0].dpr===1);
    settings = await ctx.newPage();
    await settings.goto('chrome://settings/appearance');
    await settings.locator('select#zoomLevel').selectOption('2');
    await page.bringToFront();
    await page.waitForFunction(()=>devicePixelRatio===2);
    await visible('.site-header');
    await visible('#header-search-input');
    await layout('home at 200%');
    assert(Math.abs(result.layout[1].width*2-result.layout[0].width)<=1);
    step('Chrome page zoom 100% → 200% in the same tab, header and search visible');
  }

  // T1
  await activate('#hero-laptops');
  await count(9);
  await layout('laptops');
  const narrow = await find('#toggle-filters-btn').isVisible();
  if(narrow) await activate('#toggle-filters-btn');
  await visible(ram);
  await layout('filters');
  if(phone) {
    assert(narrow && await page.evaluate(()=>navigator.maxTouchPoints>0 && innerWidth===360 && innerHeight===800));
    for(const selector of [ram,storage,'#price-min','#price-max']){
      const box = await find(selector).boundingBox();
      assert(box && box.x>=0 && box.x+box.width<=360,selector);
    }
    step('360×800 touch, memory and price controls inside viewport');
  }
  for(const [selector,n] of [[ram,7],[storage,6]]){
    await activate(selector,'Space');
    await count(n);
    assert(await find(selector).isChecked());
    if(keyboard) await focused(selector);
  }
  await type('#price-min','500');
  await type('#price-max','800');
  await count(5);
  await layout('selected filters');
  if(narrow) await activate('#show-results-btn');
  await results();
  await layout('results');
  if(phone) step('5 matching products and active RAM, SSD and price chips');
  if(tablet) {
    await resize(1024,768);
    await results();
    for(const selector of [ram,storage]) assert(await find(selector).isVisible() && await find(selector).isChecked());
    assert.equal(await find('#price-min').inputValue(),'500');
    assert.equal(await find('#price-max').inputValue(),'800');
    await layout('landscape');
    step('768×1024 → 1024×768 preserved all five results and filters');
    await resize(1366,768);
  }

  // T2
  await activate(lenovo);
  await visible('#pdp-add-btn');
  assert.match(await find('#product-title').innerText(),/Lenovo V15 G4 AMN.*Ryzen 5/i);
  assert.match(await find('#pdp-sku').innerText(),/PER\.924205/);
  assert.equal(cents(await find('#pdp-price').innerText()),68900);
  await activate('a[href="#specs-heading"]');
  if(keyboard) await focused('#specs-heading');
  const specs = await find('#pdp-specs-tbody').innerText();
  assert.match(specs,/Μνήμη RAM\s+16 GB/);
  assert.match(specs,/Αποθήκευση\s+512 GB.*SSD/);
  await layout('product');
  if (zoom) {
    await activate('#glossary summary');
    assert(await find('#glossary[open]').isVisible());
    await layout('expanded glossary');
  }
  if(tablet) step('1366×768 Lenovo V15 G4 AMN Ryzen 5 PER.924205, EUR 689');
  await activate('.specs-section a[href="#pdp-purchase"]');
  if(keyboard) await focused('#pdp-purchase');
  assert.equal(await find('#pdp-qty-input').inputValue(),'1');
  await activate('#pdp-add-btn');
  await visible('#pdp-feedback');
  await counter(1);
  if(keyboard) await focused('#pdp-feedback');
  await layout('added');
  if(tablet) await resize(768,1024);

  // T3
  await activate('#pdp-feedback a');
  await cart(1);
  if(tablet) {
    step('768×1024 preserved quantity 1 and EUR 689');
  } else {
    if(phone) {
      result.targets = {};
      for(const selector of ['.qty-btn--dec','.qty-btn--inc','.btn-danger-outline']) {
        const {width,height} = await find(selector).boundingBox();
        result.targets[selector] = [width,height];
        assert(width>=24 && height>=24);
      }
      step('Quantity and remove targets ≥24×24 CSS px');
      await resize(320,800);
      await cart(1);
    }
    await activate('.qty-btn--inc','Space');
    await cart(2);
    if(keyboard) await focused('.qty-btn--inc');
    if(keyboard) {
      // Enter on the cart's own link loads this document again without a mouse or scripted focus.
      await tabTo('#header-cart-link',true);
      const url = page.url();
      const reload = page.waitForResponse(r=>r.request().isNavigationRequest() && r.url()===url);
      await key('Enter');
      assert((await reload).ok());
    } else await page.reload();
    await cart(2);
    await activate('.btn-danger-outline');
    await empty();
    if(keyboard) await focused('#undo-remove');
    await activate('#cart-empty a[href="/products.html"]');
    await visible(cards);
    await counter(0);
    await layout('continue shopping');
    if(phone) step('320×800 cart empty, continued shopping without horizontal overflow');
    if(keyboard) step('T1–T3 via keyboard, including reloading cart via Enter on current link, final quantity 0');
    if(zoom) {
      assert(result.layout.slice(1).every(s=>s.dpr===2));
      step('T1–T3 at 200%, no page overflow or obscured fragment centres detected');
      await settings.locator('select#zoomLevel').selectOption('1');
      await page.bringToFront();
      await page.waitForFunction(()=>devicePixelRatio===1);
      assert.equal((await viewport()).width,result.layout[0].width);
      await activate('#header-cart-link');
      await empty();
      assert((await session())===sid,'Shop session changed');
      step('Restored 100% on same tab, same session cookie and empty cart');
    }
  }
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser = await chromium.launch({channel:'chrome',headless:true});
  const report = {
    started:new Date().toISOString(), origin:new URL(base).origin,
    browser:'Chrome '+browser.version(), headless:true, playwright:require('playwright/package.json').version,
    cases:[]
  };
  try{
    for(const [id,width,height] of [['TC12',1440,900],['TC13'],['TC14',360,800],['TC15',768,1024]]){
      const source = cases.find(item=>item.title.startsWith(id+' -'));
      const result = {id:'DIT2027-'+source.id,title:source.title,preconditions:source.preconditions,
        steps:[],counts:[],cart:[],layout:[]};
      report.cases.push(result);
      const start = Date.now();
      let ctx;
      try {
        ctx = id==='TC13' ? await chromium.launchPersistentContext('',{
          channel:'chrome',headless:true,viewport:null,locale:'el-GR',
          args:['--window-size=1440,900','--force-device-scale-factor=1']
        }) : await browser.newContext({viewport:{width,height},hasTouch:id==='TC14',locale:'el-GR'});
        await exercise(ctx,result,ctx.pages()[0] || await ctx.newPage(),id,source);
        assert.equal(result.steps.length,source.steps.length);
        result.status='passed';
        console.log(id,result.status);
      } catch(error) {
        result.status='failed';
        result.error=error.message;
        for (const [i, info] of source.steps.slice(result.steps.length).entries()) {
          result.steps.push({position:info.position, action:info.action, expected:info.expected_result,
            status:i===0?'failed':'skipped'});
        }
        console.error(id,error);
        process.exitCode=1;
      } finally {
        result.durationMs = Date.now()-start;
        await ctx?.close();
      }
    }
  } finally {
    await browser.close();
    report.finished=new Date().toISOString();
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(path.join(out,'views.json'),JSON.stringify(report,null,2)+'\n');
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
