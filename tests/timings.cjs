// One deterministic local sample of system response times, never a participant time.
const {chromium}=require('playwright');
const fs=require('node:fs');
const base=process.env.BASE_URL||'http://127.0.0.1:3000';
const out=process.env.OUT||'test-results';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const p=await browser.newPage({viewport:{width:360,height:780},locale:'el-GR',reducedMotion:'reduce'});
    p.setDefaultTimeout(7000);
    const r={timestamp:new Date().toISOString(),browser:browser.version(),viewport:[360,780],unit:'ms',events:[]};
    const l=s=>p.locator(s).first();
    const wait=s=>l(s).waitFor();
    const nav=async (name,sel,ready)=>{
      await l(sel).click();
      await wait(ready);
      await p.waitForLoadState('load');
      const time=await p.evaluate(()=>performance.getEntriesByType('navigation')[0].loadEventEnd);
      r.events.push({name,metric:'loadEventEnd',time:Math.round(time)});
    };
    const api=async (name,selector,part,fill)=>{
      const inp=l(selector);
      await inp.scrollIntoViewIfNeeded();
      const resp=p.waitForResponse(x=>x.url().includes(part) && x.ok());
      await inp.evaluate(e=>{
        e.addEventListener(e.type==='number'?'input':'click',()=>window.startR=performance.now(),{once:true,capture:true});
      });
      if(fill)await inp.fill(fill);else await inp.click();
      const response=await resp;
      await response.finished();
      await p.waitForFunction(x=>performance.getEntriesByName(x).some(a=>a.startTime>=window.startR),response.url());
      const time=await p.evaluate(x=>performance.getEntriesByName(x).at(-1).responseEnd-window.startR,response.url());
      r.events.push({name,metric:'event to responseEnd',time:Math.round(time)});
    };
    await p.goto(base+'/');
    await nav('catalog','#nav-laptops','.product-card-title a');
    await l('#toggle-filters-btn').click();
    await api('RAM','[name=ram][value="16"]','ram=16');
    await api('SSD','[name=storage][value="512"]','storage=512');
    await api('minimum','#price-min','minPrice=500','500');
    await api('maximum','#price-max','maxPrice=800','800');
    await l('#show-results-btn').click();
    await nav('product','.product-card-title a[href*="id=2"]','#pdp-content');
    await api('add','#pdp-add-btn','/api/cart/items');
    await wait('#pdp-feedback');
    await nav('cart','#header-cart-link','.qty-btn--inc');
    await api('increment','.qty-btn--inc','/api/cart/items/');
    await p.waitForFunction(()=>document.querySelector('.qty-input')?.textContent==='2');
    await api('remove','.btn-danger-outline','/api/cart/items/');
    await wait('#cart-empty');
    console.log(r);
    fs.writeFileSync(out+'/timings.json',JSON.stringify(r,null,2)+'\n');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

