const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage({viewport:{width:360,height:800}});
await p.goto((process.env.BASE_URL||'http://127.0.0.1:3000')+'/products.html?category=laptops');
await p.waitForSelector('.product-card');
await p.click('#nav-categories-toggle');await p.click('#toggle-filters-btn');
await p.keyboard.press('Escape');
const assert=require('node:assert/strict');
assert.equal(await p.evaluate(()=>document.activeElement.id),'toggle-filters-btn');
assert.equal(await p.getAttribute('#nav-categories-toggle','aria-expanded'),'true');
await p.keyboard.press('Escape');
assert.equal(await p.evaluate(()=>document.activeElement.id),'nav-categories-toggle');
await p.click('#toggle-filters-btn');
await p.fill('#price-max','-2');await p.click('#show-results-btn');
assert.deepEqual(await p.evaluate(()=>[document.activeElement.id,...Array.from(document.querySelectorAll('[aria-invalid=true]'),n=>n.id)]),['price-max','price-max']);
await p.fill('#price-max','800');await p.click('#show-results-btn');assert.equal(await p.locator('[aria-invalid=true]').count(),0);console.log('PASS Escape, invalid maximum, recovery');
}finally{await b.close()}})()
