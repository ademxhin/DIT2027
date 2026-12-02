import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createDatabaseConnection } from './db/connection.js';
import { initializeDatabase } from './db/init.js';
import { createSessionCartMiddleware, verifySameOriginForMutations } from './middleware/session.js';
import { createProductsRouter } from './routes/products.js';
import { createCartRouter } from './routes/cart.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

export function createApp(db) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(express.json({ limit: '16kb' }));

  // Handle malformed JSON request bodies cleanly
  app.use((err, _req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Μη έγκυρη μορφή δεδομένων JSON.' });
    }
    return next(err);
  });

  // Security headers for static and API responses
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // REST API routes
  app.use('/api/products', createProductsRouter(db));
  app.use(
    '/api/cart',
    verifySameOriginForMutations,
    createSessionCartMiddleware(db),
    createCartRouter(db)
  );

  // Explicit 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Το ζητούμενο API endpoint δεν βρέθηκε.' });
  });

  // Serve ONLY intended public frontend files
  app.use(
    express.static(PUBLIC_DIR, {
      extensions: ['html'],
      dotfiles: 'ignore',
    })
  );

  // Global error handler (never expose SQL or internal stack details)
  app.use((err, _req, res, _next) => {
    console.error('Server error:', err);
    res.status(500).json({
      error: 'Προέκυψε εσωτερικό σφάλμα διακομιστή. Παρακαλούμε δοκιμάστε ξανά.',
    });
  });

  return app;
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const db = createDatabaseConnection();
  initializeDatabase(db);

  const app = createApp(db);
  const server = app.listen(port, host, () => {
    console.log(`e-shop.gr Laptops server listening on http://${host}:${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
