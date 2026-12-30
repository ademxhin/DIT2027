# e-shop.gr — Προσβάσιμη Ανακατασκευή (Python / Flask / SQLite)

Εκπαιδευτικό πρωτότυπο ανασχεδιασμού του ηλεκτρονικού καταστήματος **e-shop.gr** με έμφαση στην ευχρηστία, τη σαφή πλοήγηση στις 12 κύριες κατηγορίες προϊόντων και την προσβασιμότητα **WCAG 2.2 Level AA** (αντίθεση χρωμάτων, πλοήγηση με πληκτρολόγιο, zoom 200%, responsive σχεδιασμός από 360px).

## Γρήγορη Εκκίνηση (GitHub Codespaces & Τοπικά)

Η εφαρμογή εκτελείται με **δύο εντολές**:

```bash
pip install -r requirements.txt
python app.py
```

- `pip install -r requirements.txt`: εγκαθιστά το Flask και το pytest.
- `python app.py`: αρχικοποιεί αυτόματα τη βάση SQLite (`backend/data/eshop.db`) με τις 12 κατηγορίες και τα δοκιμαστικά προϊόντα (αν δεν υπάρχει ήδη) και εκκινεί τον server στη θύρα `3000` (ή `PORT`).

Ανοίξτε `http://localhost:3000/` στον browser.

### Επιπλέον Εντολές

- **Χειροκίνητη φόρτωση δοκιμαστικών δεδομένων (1 εντολή):**
  ```bash
  python -m backend.db.init_db
  ```
- **Εκτέλεση αυτοματοποιημένων δοκιμών API:**
  ```bash
  pytest
  ```

## Δομή Έργου

```text
├── app.py                        # Flask application & static/API server
├── requirements.txt              # Εξαρτήσεις Python (Flask, pytest)
├── prompts.md                    # Καταγραφή βασικών αιτημάτων προς AI
├── backend/
│   ├── db/
│   │   ├── connection.py         # Σύνδεση SQLite (foreign_keys=ON, WAL)
│   │   ├── schema.sql            # Σχεσιακό σχήμα 5 πινάκων
│   │   └── init_db.py            # Αρχικοποίηση & seed 12 κατηγοριών
│   ├── middleware/
│   │   └── session.py            # Ανώνυμο HttpOnly cookie & έλεγχος origin
│   └── routes/
│       ├── categories.py         # GET /api/categories
│       ├── products.py           # GET /api/products & GET /api/products/<id>
│       └── cart.py               # GET/POST/PATCH/DELETE /api/cart
├── public/                       # Frontend (HTML5, CSS3, Vanilla JS)
│   ├── index.html                # Αρχική σελίδα (12 κατηγορίες & προσφορές)
│   ├── products.html             # Κατάλογος & δυναμικά φίλτρα
│   ├── product.html              # Λεπτομέρειες προϊόντος & τεχνικά χαρακτηριστικά
│   ├── cart.html                 # Καλάθι αγορών
│   ├── css/styles.css            # Responsive CSS (360px+, WCAG 2.2 AA)
│   ├── images/categories/*.svg   # Τοπικά διανυσματικά εικονίδια κατηγοριών
│   └── js/                       # API wrapper, common drawer & page scripts
└── tests/
    └── test_api.py               # Αυτοματοποιημένα integration tests (pytest)
```

## Σχήμα Βάσης Δεδομένων (SQLite)

Όλες οι τιμές αποθηκεύονται σε **ακέραια λεπτά (`price_cents`)** για αποφυγή σφαλμάτων κινητής υποδιαστολής:

- `categories` (`id`, `slug`, `name`, `description`, `icon`, `parent_id` -> `categories.id`, `display_order`)
- `products` (`id`, `sku`, `category_id` -> `categories.id`, `brand`, `short_title`, `title`, `full_title`, `summary_specs`, `description`, `specs_json`, `price_cents`, `original_price_cents`, `stock_qty`, `featured`, `is_offer`, `image_url`, `gallery_json`)
- `product_attributes` (`id`, `product_id` -> `products.id`, `attr_key`, `attr_label`, `attr_value`, `filter_value`)
- `carts` (`id`, `session_id`, `created_at`, `updated_at`)
- `cart_items` (`id`, `cart_id` -> `carts.id`, `product_id` -> `products.id`, `quantity` `1..10`)

## REST API

Όλες οι διαδρομές επιστρέφουν JSON με κατάλληλους κωδικούς HTTP (`200`, `201`, `400`, `403`, `404`, `409`).

- `GET /api/categories` — Επιστρέφει τις 12 κύριες κατηγορίες του `e-shop.gr` μαζί με τις υποκατηγορίες και το πλήθος προϊόντων.
- `GET /api/products` — Αναζήτηση & φιλτράρισμα (`q`, `category`, `brand`, `ram`, `storage`, `minPrice`, `maxPrice`, `offer`, `featured`, `sort`). Επιστρέφει `{ products, totalCount, activeCategory, availableFilters }`.
- `GET /api/products/<id_or_sku>` — Λεπτομέρειες προϊόντος βάσει ID ή SKU (π.χ. `PER.924118`).
- `GET /api/cart` — Προβολή καλαθιού της τρέχουσας συνεδρίας (`eshop_session`).
- `POST /api/cart/items` — Προσθήκη προϊόντος στο καλάθι (`{ productId, quantity }`).
- `PATCH /api/cart/items/<item_id>` — Ενημέρωση ποσότητας (`{ quantity }`).
- `DELETE /api/cart/items/<item_id>` — Αφαίρεση προϊόντος από το καλάθι.
