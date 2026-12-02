PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  category_id INTEGER NOT NULL,
  brand TEXT NOT NULL,
  short_title TEXT NOT NULL,
  title TEXT NOT NULL,
  full_title TEXT NOT NULL,
  cpu_short TEXT NOT NULL,
  cpu_full TEXT NOT NULL,
  ram_gb INTEGER NOT NULL CHECK (ram_gb > 0),
  ram_full TEXT NOT NULL,
  storage_gb INTEGER NOT NULL CHECK (storage_gb > 0),
  storage_full TEXT NOT NULL,
  display_short TEXT NOT NULL,
  display_full TEXT NOT NULL,
  gpu TEXT NOT NULL,
  connectivity TEXT NOT NULL,
  weight_warranty TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  stock_qty INTEGER NOT NULL CHECK (stock_qty >= 0),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  image_url TEXT NOT NULL,
  gallery_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS carts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cart_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cart_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 10),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  UNIQUE (cart_id, product_id)
);
