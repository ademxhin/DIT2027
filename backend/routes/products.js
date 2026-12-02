import express from 'express';

function mapProductRow(row) {
  let gallery = [];
  try {
    gallery = JSON.parse(row.gallery_json);
  } catch {
    gallery = [];
  }

  let stockStatus = 'in';
  let stockLabel = 'Άμεσα διαθέσιμο';
  let shippingLabel = 'Αποστολή σε 1–2 εργάσιμες ημέρες';

  if (row.stock_qty === 0) {
    stockStatus = 'out';
    stockLabel = 'Εξαντλημένο';
    shippingLabel = 'Προσωρινά μη διαθέσιμο';
  } else if (row.stock_qty <= 3) {
    stockStatus = 'low';
    stockLabel = 'Περιορισμένο απόθεμα';
    shippingLabel = 'Αποστολή σε 2–3 εργάσιμες ημέρες';
  }

  return {
    id: row.id,
    sku: row.sku,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    brand: row.brand,
    shortTitle: row.short_title,
    title: row.title,
    fullTitle: row.full_title,
    cpuShort: row.cpu_short,
    cpuFull: row.cpu_full,
    ramGb: row.ram_gb,
    ramFull: row.ram_full,
    storageGb: row.storage_gb,
    storageFull: row.storage_full,
    displayShort: row.display_short,
    displayFull: row.display_full,
    gpu: row.gpu,
    connectivity: row.connectivity,
    weightWarranty: row.weight_warranty,
    priceCents: row.price_cents,
    stockQty: row.stock_qty,
    stockStatus,
    stockLabel,
    shippingLabel,
    featured: Boolean(row.featured),
    imageUrl: row.image_url,
    gallery,
  };
}

function parseListParam(raw) {
  if (raw === undefined || raw === null || raw === '') return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr
    .flatMap((v) => String(v).split(','))
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createProductsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res, next) => {
    try {
      const conditions = [];
      const params = [];

      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (q.length > 100) {
        return res.status(400).json({ error: 'Ο όρος αναζήτησης είναι πολύ μεγάλος.' });
      }
      if (q) {
        const likePattern = `%${q.toLowerCase()}%`;
        conditions.push(
          '(LOWER(p.title) LIKE ? OR LOWER(p.full_title) LIKE ? OR LOWER(p.brand) LIKE ? OR LOWER(p.cpu_full) LIKE ? OR LOWER(p.sku) LIKE ?)'
        );
        params.push(likePattern, likePattern, likePattern, likePattern, likePattern);
      }

      const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
      if (category) {
        const allowedCategories = new Set(['business', 'ultrabook', 'student']);
        if (!allowedCategories.has(category)) {
          return res.status(400).json({ error: 'Μη έγκυρη κατηγορία laptop.' });
        }
        conditions.push('c.slug = ?');
        params.push(category);
      }

      if (req.query.featured === '1' || req.query.featured === 'true') {
        conditions.push('p.featured = 1');
      }

      const brands = parseListParam(req.query.brand);
      if (brands.length > 0) {
        const placeholders = brands.map(() => '?').join(', ');
        conditions.push(`LOWER(p.brand) IN (${placeholders})`);
        for (const b of brands) {
          params.push(b.toLowerCase());
        }
      }

      const ramListRaw = parseListParam(req.query.ram);
      if (ramListRaw.length > 0) {
        const ramNums = ramListRaw.map((v) => Number(v));
        if (ramNums.some((n) => !Number.isInteger(n) || n <= 0)) {
          return res.status(400).json({ error: 'Μη έγκυρη τιμή μνήμης RAM.' });
        }
        const placeholders = ramNums.map(() => '?').join(', ');
        conditions.push(`p.ram_gb IN (${placeholders})`);
        params.push(...ramNums);
      }

      const storageListRaw = parseListParam(req.query.storage);
      if (storageListRaw.length > 0) {
        const storageNums = storageListRaw.map((v) => Number(v));
        if (storageNums.some((n) => !Number.isInteger(n) || n <= 0)) {
          return res.status(400).json({ error: 'Μη έγκυρη χωρητικότητα αποθήκευσης.' });
        }
        const placeholders = storageNums.map(() => '?').join(', ');
        conditions.push(`p.storage_gb IN (${placeholders})`);
        params.push(...storageNums);
      }

      let minCents = null;
      if (req.query.minPrice !== undefined && req.query.minPrice !== '') {
        const minEuro = Number(req.query.minPrice);
        if (!Number.isFinite(minEuro) || minEuro < 0) {
          return res.status(400).json({ error: 'Η ελάχιστη τιμή πρέπει να είναι μη αρνητικός αριθμός.' });
        }
        minCents = Math.round(minEuro * 100);
        conditions.push('p.price_cents >= ?');
        params.push(minCents);
      }

      let maxCents = null;
      if (req.query.maxPrice !== undefined && req.query.maxPrice !== '') {
        const maxEuro = Number(req.query.maxPrice);
        if (!Number.isFinite(maxEuro) || maxEuro < 0) {
          return res.status(400).json({ error: 'Η μέγιστη τιμή πρέπει να είναι μη αρνητικός αριθμός.' });
        }
        maxCents = Math.round(maxEuro * 100);
        conditions.push('p.price_cents <= ?');
        params.push(maxCents);
      }

      if (minCents !== null && maxCents !== null && minCents > maxCents) {
        return res.status(400).json({
          error: 'Η μέγιστη τιμή πρέπει να είναι μεγαλύτερη από την ελάχιστη.',
        });
      }

      const sortParam = typeof req.query.sort === 'string' ? req.query.sort : 'featured';
      let orderClause = 'p.featured DESC, p.id ASC';
      if (sortParam === 'price-asc') {
        orderClause = 'p.price_cents ASC, p.id ASC';
      } else if (sortParam === 'price-desc') {
        orderClause = 'p.price_cents DESC, p.id ASC';
      } else if (sortParam !== 'featured') {
        return res.status(400).json({ error: 'Μη έγκυρη επιλογή ταξινόμησης.' });
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const sql = `
        SELECT p.*, c.slug AS category_slug, c.name AS category_name
        FROM products p
        INNER JOIN categories c ON c.id = p.category_id
        ${whereClause}
        ORDER BY ${orderClause}
      `;

      const rows = db.prepare(sql).all(...params);
      const totalRow = db.prepare('SELECT COUNT(*) AS total FROM products').get();
      const categories = db.prepare('SELECT id, slug, name, description FROM categories ORDER BY id ASC').all();

      return res.status(200).json({
        products: rows.map(mapProductRow),
        totalCount: totalRow.total,
        categories,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const rawId = String(req.params.id || '').trim();
      if (!rawId) {
        return res.status(400).json({ error: 'Απαιτείται αναγνωριστικό προϊόντος.' });
      }

      const isNumericId = /^\d+$/.test(rawId);
      const sql = `
        SELECT p.*, c.slug AS category_slug, c.name AS category_name
        FROM products p
        INNER JOIN categories c ON c.id = p.category_id
        WHERE ${isNumericId ? 'p.id = ?' : 'p.sku = ?'}
      `;

      const row = db.prepare(sql).get(isNumericId ? Number(rawId) : rawId);
      if (!row) {
        return res.status(404).json({ error: 'Το προϊόν δεν βρέθηκε.' });
      }

      return res.status(200).json({ product: mapProductRow(row) });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
