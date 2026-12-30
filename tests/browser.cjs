// Run against a local Flask server with seeded data. Each run gets a new cookie jar.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium, firefox, webkit } = require('playwright');
const url = process.env.BASE_URL || 'http://127.0.0.1:3000';
const out = process.env.OUT || 'test-results';
fs.mkdirSync(out, {recursive:true});
const sizes = [[320,640],[360,780],[390,844],[412,915],[568,320],[768,1024],[820,1180],[899,900],[900,900],[1024,768],[1280,720],[1440,900],[1920,1080],[640,400,2]];
const tags = ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'];
const result = {axe:require('axe-core/package.json').version,tags,runs:[]};
const bugs = [];
const engine = process.env.ENGINE || 'chrome';
const file = out + '/' + engine + '.json';
const save = () => fs.writeFileSync(file, JSON.stringify({...result,bugs},null,2)+'\n');
async function flow(browser,[width,height,dpr=1],zoomContext){
  const id = [engine,width,height].join('-');
  const ctx = zoomContext || await browser.newContext({viewport:{width,height}, deviceScaleFactor:dpr,hasTouch:width<=820 && dpr===1,locale:'el-GR',reducedMotion:'reduce'});
  const page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  const run = {width,height,dpr,states:[]};
  result.runs.push(run);
  const el = s=>page.locator(s).first();
  const click = s=>el(s).click();
  const visible = s=>el(s).waitFor({state:'visible'});
  const fail = (...args)=>bugs.push([id,...args]);
  page.on('pageerror',e=>fail('JavaScript',e.message));
  page.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('/favicon.ico')) fail(r.status(),r.url().replace(url,''))});
  page.on('request',r=>{if(r.url().startsWith('http') && !r.url().startsWith(url+'/')) fail('external', r.url())});
  async function inspect(name, selector) {
    await visible(selector);
    await page.evaluate(async()=>{await document.fonts.ready; await Promise.all([...document.images].filter(i=>i.loading!=='lazy').map(i=>i.decode().catch(()=>{})))});
    const stats=await page.evaluate(()=>({
      overflow:document.documentElement.scrollWidth-innerWidth,
      broken:[...document.images].filter(i=>i.complete && !i.naturalWidth).map(i=>i.getAttribute('src')),
      h1:document.querySelectorAll('main h1').length
    }));
    if(stats.overflow>1 || stats.broken.length || stats.h1!==1) fail(name,stats);
    if(engine==='chrome' && (width===360 || width===1440 || width===768 || width===320)) {
      await page.screenshot({path:out+'/'+id+'-'+name+'.png', animations:'disabled'});
    }
    const s={name,...stats};
    if(engine==='chrome' && [320,360,640,768,1440].includes(width)){
      if (!await page.evaluate(()=>!!window.axe)) await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
      const audit=await page.evaluate(async tags=>{
        const r=await axe.run(document,{runOnly:{type:'tag',values:tags},resultTypes:['violations','incomplete']});
        return {passes:r.passes.length,review:r.incomplete.map(v=>v.id),violations:r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target.join(' ')),reason:v.nodes[0].failureSummary}))}
      },tags);
      Object.assign(s,audit);
      if(audit.violations.length) fail(name,audit.violations);
    }
    run.states.push(s);
  }
  try {
    await page.goto(url+'/');
    if(zoomContext){
      run.zoom=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));
      assert.equal(run.zoom.dpr,2);
    }
    await inspect('home','#nav-laptops');
    if(width===360){
      run.targets=await page.evaluate(()=>['nav-categories-toggle','header-search-input','header-cart-link'].map(id=>{
        const {x,y,width:w,height:h}=document.getElementById(id).getBoundingClientRect();
        const cx=x+w/2,cy=y+h/2,dx=cx-innerWidth/2,dy=cy-innerHeight/2,D=Math.hypot(dx,dy);
        const W=Math.min(w*D/Math.abs(dx),h*D/Math.abs(dy));
        return {id,cx,cy,w,h,D,W,ID:Math.log2(1+D/W)};
      }));
    }
    await page.keyboard.press('Tab');
    // On Windows, the Playwright WebKit port tabs through form fields only.
    run.firstTab=await page.evaluate(()=>document.activeElement.id || document.activeElement.className);
    if(engine==='webkit' && run.firstTab==='header-search-input') await el('.skip-link').focus();
    assert(await el('.skip-link').evaluate(n=>n===document.activeElement),'First Tab must show skip link');
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>location.hash==='#main-content');
    await el('#nav-categories-toggle').focus();
    await page.keyboard.press('Enter');
    await inspect('categories','#categories-drawer');
    await page.keyboard.press('Escape');
    await el('#categories-drawer').waitFor({state:'hidden'});
    assert(await el('#nav-categories-toggle').evaluate(n=>n===document.activeElement),'Focus after Escape');
    await click('#nav-laptops');
    await inspect('catalog','.product-card-title a');
    if(await el('#toggle-filters-btn').isVisible()) await click('#toggle-filters-btn');
    await visible('[name=ram][value="16"]');
    await inspect('filters','#price-min');
    for(const [key,val] of [['ram','16'],['storage','512']]){
      const input=el('[name='+key+'][value="'+val+'"]');
      await input.focus();
      await page.keyboard.press('Space');
      await page.waitForFunction(([key,val])=>new URLSearchParams(location.search).get(key)===val,[key,val]);
      await page.waitForTimeout(150);
      assert(await input.isChecked(),key);
      assert(await input.evaluate(n=>document.activeElement===n),'Lost keyboard focus '+key);
    }
    await el('#price-min').fill('500');
    await el('#price-max').fill('800');
    await page.waitForFunction(()=>new URLSearchParams(location.search).get('maxPrice')==='800');
    if(await el('#show-results-btn').isVisible()) await click('#show-results-btn');
    await page.waitForFunction(()=>document.querySelectorAll('#products-grid .product-card').length===5);
    const ids=await page.locator('#products-grid .product-card-title a').evaluateAll(as=>as.map(a=>Number(new URL(a.href).searchParams.get('id'))).sort((a,b)=>a-b));
    assert.deepEqual(ids,[2,3,4,5,35]);
    await inspect('results','#active-filters-bar');
    await click('.product-card-title a[href*="id=2"]');
    await inspect('product','#pdp-specs-tbody tr');
    const txt=await el('#pdp-specs-tbody').innerText();
    assert.match(txt,/16\s*GB/i); assert.match(txt,/512\s*GB/i);
    await click('#pdp-add-btn');
    await inspect('added','#pdp-feedback');
    await click('#header-cart-link');
    await inspect('cart','.qty-btn--inc');
    await click('.qty-btn--inc');
    await page.waitForFunction(()=>document.querySelector('.qty-input')?.textContent.trim()==='2');
    assert.equal((await el('#summary-total').innerText()).replace(/\D/g,''),'137800');
    await inspect('double','.btn-danger-outline');
    await click('.btn-danger-outline');
    await inspect('empty','#cart-empty');
    assert(await el('#undo-remove').evaluate(n=>document.activeElement===n),'Focus on undo after removal');
    await page.keyboard.press('Enter');
    await visible('.qty-btn--inc');
    assert.equal(await el('.qty-input').textContent(),'2');
    await click('.btn-danger-outline');
    await visible('#cart-empty');
    await page.reload();
    await visible('#cart-empty');
    await el('#header-search-input').fill('xyz987nomatch');
    await page.keyboard.press('Enter');
    await inspect('none','#catalog-empty');
    await click('#empty-clear-btn');
    await visible('.product-card-title a');
    if(await el('#toggle-filters-btn').isVisible()) await click('#toggle-filters-btn');
    await el('#price-min').fill('800');
    await el('#price-max').fill('500');
    await inspect('invalid','#price-error');
    await el('#price-min').fill('500');
    await el('#price-max').fill('800');
    await el('#price-error').waitFor({state:'hidden'});
    run.complete=true;
  } catch(e) {
    fail('Flow at '+page.url().replace(url,''),e.message);
    await page.screenshot({path:out+'/'+id+'-failure.png'}).catch(()=>{});
  } finally {
    await ctx.close();
    save();
    console.log(id,run.states.length,run.complete?'complete':'interrupted',JSON.stringify(bugs.filter(v=>v[0]===id)).slice(0,900));
  }
}
(async()=>{
  const browser=await ({chrome:chromium,msedge:chromium,chromium,webkit,firefox})[engine].launch(['chrome','msedge'].includes(engine)?{channel:engine}:{});
  result.browser=browser.version();
  const widths=process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : null;
  const queue=sizes.filter(([w])=>!widths||widths.includes(w));
  await Promise.all(Array.from({length:2},async()=>{while(queue.length)await flow(browser,queue.shift())}));
  await browser.close();
  if(engine==='chrome' && !widths){
    const path=require('node:path'),os=require('node:os');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dit2027-zoom-'));
    try {
      fs.mkdirSync(path.join(dir,'Default'));
      fs.writeFileSync(path.join(dir,'Default','Preferences'),JSON.stringify({partition:{default_zoom_level:{x:Math.log(2)/Math.log(1.2)}}}));
      const ctx=await chromium.launchPersistentContext(dir,{channel:'chrome',viewport:null,headless:true,locale:'el-GR',args:['--window-size=1440,900','--force-device-scale-factor=1']});
      const dim=await ctx.pages()[0].evaluate(()=>[innerWidth,innerHeight,devicePixelRatio]);
      await flow(null,dim,ctx);
    } finally { fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}) }
  }
  save();
  if(!result.runs.length || bugs.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1)});

