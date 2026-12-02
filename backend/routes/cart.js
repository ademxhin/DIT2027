import express from 'express';

const MAX_ITEM_QUANTITY = 10;

function buildCartResponse(db, cartId) {
  const rows = db
    .prepare(
      `
      SELECT
        ci.id AS cart_item_id,
        ci.quantity,
        p.id AS product_id,
        p.sku,
        p.brand,
        p.short_title,
        p.title,
        p.cpu_short,
        p.ram_gb,
        p.storage_gb,
        p.price_cents,
        p.stock_qty,
        p.image_url
      FROM cart_items ci
      INNER JOIN products p ON p.id = ci.product_id
      WHERE ci.cart_id = ?
      ORDER BY ci.created_at ASC, ci.id ASC
    `
    )
    .all(cartId);

  let totalQty = 0;
  let subtotalCents = 0;

  const items = rows.map((row) => {
    const lineTotalCents = row.price_cents * row.quantity;
    totalQty += row.quantity;
    subtotalCents += lineTotalCents;

    return {
      id: row.cart_item_id,
      productId: row.product_id,
      sku: row.sku,
      brand: row.brand,
      shortTitle: row.short_title,
      title: row.title,
      cpuShort: row.cpu_short,
      ramGb: row.ram_gb,
      storageGb: row.storage_gb,
      unitPriceCents: row.price_cents,
      quantity: row.quantity,
      lineTotalCents,
      stockQty: row.stock_qty,
      imageUrl: row.image_url,
    };
  });

  const shippingCents = 0; // Free shipping for laptops
  const totalCents = subtotalCents + shippingCents;

  return {
    items,
    summary: {
      totalQty,
      subtotalCents,
      shippingCents,
      totalCents,
    },
  };
}

function parsePositiveInt(val) {
  if (typeof val === 'boolean' || val === null || val === undefined || val === '') {
    return null;
  }
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

export function createCartRouter(db) {
  const router = express.Router();

  router.get('/', (req, res, next) => {
    try {
      const cart = buildCartResponse(db, req.cartId);
      return res.status(200).json(cart);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/items', (req, res, next) => {
    try {
      const productId = parsePositiveInt(req.body?.productId);
      const quantity = parsePositiveInt(req.body?.quantity);

      if (!productId) {
        return res.status(400).json({ error: 'Μη έγκυρο αναγνωριστικό προϊόντος.' });
      }
      if (!quantity || quantity > MAX_ITEM_QUANTITY) {
        return res.status(400).json({
          error: `Η ποσότητα πρέπει να είναι ακέραιος αριθμός από 1 έως ${MAX_ITEM_QUANTITY}.`,
        });
      }

      const product = db
        .prepare('SELECT id, short_title, stock_qty, price_cents FROM products WHERE id = ?')
        .get(productId);

      if (!product) {
        return res.status(404).json({ error: 'Το προϊόν δεν βρέθηκε.' });
      }

      if (product.stock_qty <= 0) {
        return res.status(409).json({
          error: `Το «${product.short_title}» είναι προσωρινά εξαντλημένο.`,
        });
      }

      const existing = db
        .prepare('SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ?')
        .get(req.cartId, productId);

      const nextQty = (existing ? existing.quantity : 0) + quantity;

      if (nextQty > product.stock_qty) {
        return res.status(409).json({
          error: `Δεν υπάρχει επαρκές απόθεμα. Διαθέσιμα τεμάχια: ${product.stock_qty}.`,
        });
      }

      if (nextQty > MAX_ITEM_QUANTITY) {
        return res.status(400).json({
          error: `Η μέγιστη ποσότητα ανά προϊόν στο καλάθι είναι ${MAX_ITEM_QUANTITY} τεμάχια.`,
        });
      }

      let savedItemId;
      let statusCode = 201;

      const writeTx = db.transaction(() => {
        if (existing) {
          db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ? AND cart_id = ?').run(
            nextQty,
            existing.id,
            req.cartId
          );
          savedItemId = existing.id;
          statusCode = 200;
        } else {
          const info = db
            .prepare('INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)')
            .run(req.cartId, productId, nextQty);
          savedItemId = Number(info.lastInsertRowid);
          statusCode = 201;
        }
        db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(req.cartId);
      });

      writeTx();

      const cart = buildCartResponse(db, req.cartId);
      const item = cart.items.find((i) => i.id === savedItemId) ?? null;

      return res.status(statusCode).json({
        message: `Το «${product.short_title}» προστέθηκε στο καλάθι σας.`,
        item,
        cart,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/items/:id', (req, res, next) => {
    try {
      const itemId = parsePositiveInt(req.params.id);
      const quantity = parsePositiveInt(req.body?.quantity);

      if (!itemId) {
        return res.status(400).json({ error: 'Μη έγκυρο αναγνωριστικό στοιχείου καλαθιού.' });
      }
      if (!quantity || quantity > MAX_ITEM_QUANTITY) {
        return res.status(400).json({
          error: `Η ποσότητα πρέπει να είναι ακέραιος αριθμός από 1 έως ${MAX_ITEM_QUANTITY}.`,
        });
      }

      // Strictly scope lookup to the current session's cart_id
      const existing = db
        .prepare(
          `
          SELECT ci.id, ci.product_id, p.short_title, p.stock_qty
          FROM cart_items ci
          INNER JOIN products p ON p.id = ci.product_id
          WHERE ci.id = ? AND ci.cart_id = ?
        `
        )
        .get(itemId, req.cartId);

      if (!existing) {
        return res.status(404).json({ error: 'Το προϊόν δεν βρέθηκε στο καλάθι σας.' });
      }

      if (existing.stock_qty <= 0) {
        return res.status(409).json({
          error: `Το «${existing.short_title}» είναι πλέον εξαντλημένο.`,
        });
      }

      if (quantity > existing.stock_qty) {
        return res.status(409).json({
          error: `Δεν υπάρχει επαρκές απόθεμα. Διαθέσιμα τεμάχια: ${existing.stock_qty}.`,
        });
      }

      const updateTx = db.transaction(() => {
        db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ? AND cart_id = ?').run(
          quantity,
          itemId,
          req.cartId
        );
        db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(req.cartId);
      });

      updateTx();

      const cart = buildCartResponse(db, req.cartId);
      return res.status(200).json({
        message: `Η ποσότητα για «${existing.short_title}» ενημερώθηκε σε ${quantity}.`,
        cart,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/items/:id', (req, res, next) => {
    try {
      const itemId = parsePositiveInt(req.params.id);
      if (!itemId) {
        return res.status(400).json({ error: 'Μη έγκυρο αναγνωριστικό στοιχείου καλαθιού.' });
      }

      // Strictly scope lookup & deletion to the current session's cart_id
      const existing = db
        .prepare(
          `
          SELECT ci.id, p.short_title
          FROM cart_items ci
          INNER JOIN products p ON p.id = ci.product_id
          WHERE ci.id = ? AND ci.cart_id = ?
        `
        )
        .get(itemId, req.cartId);

      if (!existing) {
        return res.status(404).json({ error: 'Το προϊόν δεν βρέθηκε στο καλάθι σας.' });
      }

      const deleteTx = db.transaction(() => {
        db.prepare('DELETE FROM cart_items WHERE id = ? AND cart_id = ?').run(
          itemId,
          req.cartId
        );
        db.prepare('UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(req.cartId);
      });

      deleteTx();

      const cart = buildCartResponse(db, req.cartId);
      return res.status(200).json({
        message: `Το «${existing.short_title}» αφαιρέθηκε από το καλάθι.`,
        cart,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
