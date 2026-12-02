import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabaseConnection } from '../backend/db/connection.js';
import { initializeDatabase } from '../backend/db/init.js';
import { createApp } from '../backend/server.js';

describe('e-shop.gr Laptops REST API', () => {
  let db;
  let server;
  let baseUrl;

  before(async () => {
    db = createDatabaseConnection(':memory:');
    initializeDatabase(db);
    const app = createApp(db);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });

  it('GET /api/products returns seeded laptops and supports search, filters, and sorting', async () => {
    const resAll = await fetch(`${baseUrl}/api/products`);
    assert.equal(resAll.status, 200);
    const allData = await resAll.json();
    assert.equal(allData.products.length, 8);
    assert.equal(allData.totalCount, 8);

    // Filter by manufacturer, RAM, storage, price range, and sort
    const resFiltered = await fetch(
      `${baseUrl}/api/products?brand=Lenovo,Dell&ram=16&minPrice=800&maxPrice=1400&sort=price-desc`
    );
    assert.equal(resFiltered.status, 200);
    const filtered = await resFiltered.json();
    assert.equal(filtered.products.length, 2);
    assert.equal(filtered.products[0].sku, 'PER.925041'); // 1299 EUR first
    assert.equal(filtered.products[1].sku, 'PER.924118'); // 899 EUR second

    // Search query
    const resSearch = await fetch(`${baseUrl}/api/products?q=MacBook`);
    assert.equal(resSearch.status, 200);
    const searched = await resSearch.json();
    assert.equal(searched.products.length, 1);
    assert.equal(searched.products[0].brand, 'Apple');
  });

  it('GET /api/products rejects invalid price range with 400', async () => {
    const res = await fetch(`${baseUrl}/api/products?minPrice=1200&maxPrice=500`);
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error);
  });

  it('GET /api/products/:id returns product details or 404 when missing', async () => {
    const resOk = await fetch(`${baseUrl}/api/products/1`);
    assert.equal(resOk.status, 200);
    const dataOk = await resOk.json();
    assert.equal(dataOk.product.sku, 'PER.924118');
    assert.equal(dataOk.product.priceCents, 89900);

    const resBySku = await fetch(`${baseUrl}/api/products/PER.924118`);
    assert.equal(resBySku.status, 200);
    const skuData = await resBySku.json();
    assert.equal(skuData.product.id, 1);

    const resMissing = await fetch(`${baseUrl}/api/products/99999`);
    assert.equal(resMissing.status, 404);
  });

  it('Cart flow: create session, add item, update quantity, reject invalid/stock-exceeding, and remove item', async () => {
    // 1. Fetch initial empty cart and capture anonymous session cookie
    const resInit = await fetch(`${baseUrl}/api/cart`);
    assert.equal(resInit.status, 200);
    const cookieHeader = resInit.headers.get('set-cookie');
    assert.ok(cookieHeader && cookieHeader.includes('eshop_session='));
    const sessionCookie = cookieHeader.split(';')[0];

    const initCart = await resInit.json();
    assert.equal(initCart.items.length, 0);
    assert.equal(initCart.summary.totalCents, 0);

    // 2. Add Lenovo ThinkPad (id=1, priceCents=89900)
    const resAdd = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ productId: 1, quantity: 2 }),
    });
    assert.equal(resAdd.status, 201);
    const addData = await resAdd.json();
    assert.equal(addData.cart.items.length, 1);
    assert.equal(addData.cart.summary.totalQty, 2);
    assert.equal(addData.cart.summary.subtotalCents, 179800);
    const cartItemId = addData.item.id;

    // 3. Update quantity via PATCH
    const resPatch = await fetch(`${baseUrl}/api/cart/items/${cartItemId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ quantity: 3 }),
    });
    assert.equal(resPatch.status, 200);
    const patchData = await resPatch.json();
    assert.equal(patchData.cart.summary.totalQty, 3);
    assert.equal(patchData.cart.summary.totalCents, 269700);

    // 4. Reject invalid quantity (400) and malformed JSON (400)
    const resBadQty = await fetch(`${baseUrl}/api/cart/items/${cartItemId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ quantity: 0 }),
    });
    assert.equal(resBadQty.status, 400);

    const resMalformedJson = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
      },
      body: '{bad-json',
    });
    assert.equal(resMalformedJson.status, 400);

    // 5. Reject out-of-stock product (PER.922901, id=8, stock_qty=0) and exceeding stock (PER.921804, id=3, stock_qty=2) with 409
    const resOut = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ productId: 8, quantity: 1 }),
    });
    assert.equal(resOut.status, 409);

    const resOverStock = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ productId: 3, quantity: 5 }),
    });
    assert.equal(resOverStock.status, 409);

    // 6. Session isolation: another session cannot PATCH or DELETE item belonging to session 1
    const resOtherSession = await fetch(`${baseUrl}/api/cart`);
    const otherCookie = resOtherSession.headers.get('set-cookie').split(';')[0];

    const resCrossPatch = await fetch(`${baseUrl}/api/cart/items/${cartItemId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: otherCookie,
      },
      body: JSON.stringify({ quantity: 1 }),
    });
    assert.equal(resCrossPatch.status, 404);

    const resCrossDelete = await fetch(`${baseUrl}/api/cart/items/${cartItemId}`, {
      method: 'DELETE',
      headers: { Cookie: otherCookie },
    });
    assert.equal(resCrossDelete.status, 404);

    // 7. Owner session deletes item cleanly
    const resDelete = await fetch(`${baseUrl}/api/cart/items/${cartItemId}`, {
      method: 'DELETE',
      headers: { Cookie: sessionCookie },
    });
    assert.equal(resDelete.status, 200);
    const deleteData = await resDelete.json();
    assert.equal(deleteData.cart.items.length, 0);
    assert.equal(deleteData.cart.summary.totalCents, 0);
  });

  it('Public frontend pages load with HTML and backend/database files are not served publicly', async () => {
    for (const pagePath of ['/', '/index.html', '/products.html', '/product.html', '/cart.html']) {
      const resPage = await fetch(`${baseUrl}${pagePath}`);
      assert.equal(resPage.status, 200, `${pagePath} should return 200`);
      const contentType = resPage.headers.get('content-type') || '';
      assert.match(contentType, /text\/html/);
    }

    const resBackend = await fetch(`${baseUrl}/backend/server.js`);
    assert.equal(resBackend.status, 404);
    const resDb = await fetch(`${baseUrl}/backend/db/schema.sql`);
    assert.equal(resDb.status, 404);
  });
});
