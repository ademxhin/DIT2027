# e-shop.gr Laptops — Accessible Full-Stack Educational Prototype

An independent educational prototype redesigning the laptop browsing, filtering, and shopping cart experience inspired by `e-shop.gr`, built with semantic HTML5, CSS3, Vanilla JavaScript, Node.js, Express, and SQLite, targeting WCAG 2.2 Level AA accessibility practices.

## Quick Start (GitHub Codespaces & Local)

Run the application with exactly two commands:

```bash
npm ci
npm start
```

- `npm ci` installs exact locked dependencies from `package-lock.json`.
- `npm start` automatically initializes and seeds the SQLite database (`backend/data/eshop.db`) if it does not already exist, then starts the Express server on port `3000` (or `process.env.PORT`).

Open `http://localhost:3000/` in your browser.

### Additional Scripts

- `npm run db:init` — Manually initialize and seed the SQLite database.
- `npm test` — Run automated REST API integration tests using Node.js built-in test runner (`node --test`).
- `npm run lint` — Syntax-check all backend, frontend, and test JavaScript files (`node --check`).

## Why `package.json` and `package-lock.json` instead of `requirements.txt`?

`requirements.txt` is a Python packaging convention used by `pip` in Python projects. Because this application is built with **Node.js and Express** (JavaScript), dependencies and execution scripts are managed by npm via:

- **`package.json`**: Declares runtime dependencies (`express`, `better-sqlite3`), Node module type (`"type": "module"`), and project scripts (`start`, `db:init`, `test`).
- **`package-lock.json`**: Locks the exact dependency tree and integrity checksums so `npm ci` performs fast, deterministic installations across GitHub Codespaces and local machines.

## Project Structure

```text
├── backend/
│   ├── db/
│   │   ├── connection.js      # SQLite connection helper (foreign keys & WAL enabled)
│   │   ├── schema.sql         # Relational schema (categories, products, carts, cart_items)
│   │   └── init.js            # Idempotent schema creation and sample Greek laptop catalog seed
│   ├── middleware/
│   │   └── session.js         # Anonymous HttpOnly session cookie & mutation origin verification
│   ├── routes/
│   │   ├── products.js        # GET /api/products & GET /api/products/:id
│   │   └── cart.js            # GET/POST/PATCH/DELETE /api/cart endpoints
│   └── server.js              # Express server serving API and public/ static files
├── public/                    # Publicly served static frontend (HTML5, CSS3, Vanilla JS)
│   ├── index.html             # Homepage
│   ├── products.html          # Catalogue & filters
│   ├── product.html           # Product details & technical specs
│   ├── cart.html              # Shopping cart
│   ├── css/
│   │   └── styles.css         # Responsive stylesheet (320px/360px/1440px, 200% text zoom)
│   └── js/
│       ├── api.js             # Fetch API wrapper & currency/storage formatters
│       ├── common.js          # Shared cart badge sync, image fallback, stock badges
│       ├── home.js            # Featured laptops loader
│       ├── products.js        # Search, combined filters, sorting, active filter chips
│       ├── product.js         # Gallery switcher, quantity stepper, add-to-cart
│       └── cart.js            # Cart quantity updates, removal, server-calculated totals
├── tests/
│   └── api.test.js            # Automated REST API & session isolation test suite
├── package.json
├── package-lock.json
├── .gitignore
└── README.md
```

## Database Schema (SQLite)

Monetary values are stored strictly as **integer cents** (`price_cents`) to avoid floating-point rounding errors.

- `categories` (`id` PK, `slug` UNIQUE, `name`, `description`)
- `products` (`id` PK, `sku` UNIQUE, `category_id` FK -> `categories.id`, `brand`, specs, `price_cents`, `stock_qty`, `featured`, `image_url`, `gallery_json`)
- `carts` (`id` PK, `session_id` UNIQUE, `created_at`, `updated_at`)
- `cart_items` (`id` PK, `cart_id` FK -> `carts.id` ON DELETE CASCADE, `product_id` FK -> `products.id`, `quantity` CHECK `1..10`, UNIQUE `(cart_id, product_id)`)

## REST API Documentation

All endpoints return JSON and use standard HTTP status codes (`200`, `201`, `400`, `404`, `409`, `500`).

### Products

- **`GET /api/products`**
  - Query parameters:
    - `q` — Search across title, brand, CPU, or SKU.
    - `category` — Category slug (`business`, `ultrabook`, `student`).
    - `brand` — Comma-separated or repeated manufacturer names (`Lenovo`, `Dell`, `HP`, `ASUS`, `Apple`, `Acer`).
    - `ram` — Comma-separated or repeated RAM values in GB (`8`, `16`, `32`).
    - `storage` — Comma-separated or repeated SSD capacities in GB (`256`, `512`, `1024`).
    - `minPrice` / `maxPrice` — Non-negative numeric prices in EUR (`400` returns `400 Bad Request` if `minPrice > maxPrice`).
    - `sort` — `featured` (default), `price-asc`, or `price-desc`.
  - Response (`200 OK`): `{ products, totalCount, categories }`

- **`GET /api/products/:id`**
  - `:id` accepts numeric product ID or SKU (e.g., `1` or `PER.924118`).
  - Response (`200 OK`): `{ product }` or (`404 Not Found`)

### Shopping Cart (Session-Isolated)

An anonymous `HttpOnly` cookie (`eshop_session`) isolates each browser session's cart. Prices and totals are computed strictly on the server.

- **`GET /api/cart`** — Returns `{ items, summary: { totalQty, subtotalCents, shippingCents, totalCents } }`.
- **`POST /api/cart/items`** — Body: `{ productId, quantity }`. Validates product existence (`404`), quantity `1..10` (`400`), and stock availability (`409`). Returns `201 Created` (or `200 OK` if quantity merged) with `{ message, item, cart }`.
- **`PATCH /api/cart/items/:id`** — Body: `{ quantity }`. Validates session ownership (`404` if missing or owned by another session), quantity `1..10` (`400`), and stock availability (`409`). Returns `200 OK` with `{ message, cart }`.
- **`DELETE /api/cart/items/:id`** — Removes item belonging to the active session (`404` if missing or owned by another session). Returns `200 OK` with `{ message, cart }`.
