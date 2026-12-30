import json
import re
import sqlite3
import unicodedata
from flask import Blueprint, jsonify, request

FILTERS = {"brand", "ram", "storage"}
SINGLE_PARAMS = {"q", "category", "minPrice", "maxPrice", "offer", "featured", "sort"}


def _normalize(text: str) -> str:
    # SQLite LIKE only folds ASCII by default. Greek users often omit accents.
    decomposed = unicodedata.normalize("NFD", text.casefold())
    letters = "".join(c for c in decomposed if not unicodedata.combining(c))
    return re.sub(r"(?<=\d)\s+(?=[gt]b\b)", "", letters)


def _parse_price(raw: str) -> int | None:
    if not raw:
        return None
    if not re.fullmatch(r"[0-9]{1,9}(?:[.,][0-9]{1,2})?", raw):
        raise ValueError
    euros, _, cents = raw.replace(",", ".").partition(".")
    return 100 * int(euros) + int(cents.ljust(2, "0"))


def _stock_info(stock_qty: int) -> tuple[str, str]:
    if stock_qty <= 0:
        return "out", "Εξαντλήθηκε"
    if stock_qty <= 4:
        return "low", f"Τελευταία {stock_qty} τεμάχια"
    return "in", "Άμεσα διαθέσιμο"


def _serialize_product(row: sqlite3.Row, attrs: list[sqlite3.Row] | None = None) -> dict:
    stock_status, stock_label = _stock_info(int(row["stock_qty"]))
    try:
        gallery = json.loads(row["gallery_json"])
    except (ValueError, TypeError):
        gallery = [row["image_url"]]

    try:
        specs = json.loads(row["specs_json"])
    except (ValueError, TypeError):
        specs = {}

    attr_map = {}
    if attrs:
        for a in attrs:
            attr_map[a["attr_key"]] = {
                "label": a["attr_label"],
                "value": a["attr_value"],
                "filterValue": a["filter_value"],
            }

    return {
        "id": row["id"],
        "sku": row["sku"],
        "categoryId": row["category_id"],
        "categorySlug": row["category_slug"],
        "categoryName": row["category_name"],
        "parentCategorySlug": row["parent_slug"],
        "parentCategoryName": row["parent_name"],
        "brand": row["brand"],
        "shortTitle": row["short_title"],
        "title": row["title"],
        "fullTitle": row["full_title"],
        "summarySpecs": row["summary_specs"],
        "description": row["description"],
        "specs": specs,
        "attributes": attr_map,
        "priceCents": row["price_cents"],
        "originalPriceCents": row["original_price_cents"],
        "stockQty": row["stock_qty"],
        "stockStatus": stock_status,
        "stockLabel": stock_label,
        "featured": bool(row["featured"]),
        "isOffer": bool(row["is_offer"]),
        "imageUrl": row["image_url"],
        "gallery": gallery,
    }


def _parse_multi_param(name: str) -> list[str]:
    values: list[str] = []
    for raw in request.args.getlist(name):
        for part in raw.split(","):
            cleaned = part.strip()
            if cleaned and cleaned not in values:
                values.append(cleaned)
    return values


def create_products_blueprint(get_db) -> Blueprint:
    bp = Blueprint("products", __name__)

    @bp.get("/api/products")
    def list_products():
        conn: sqlite3.Connection = get_db()

        if len(request.query_string) > 8192 or set(request.args) - SINGLE_PARAMS - FILTERS:
            return jsonify({"error": "Μη έγκυρες παράμετροι αναζήτησης."}), 400
        if any(len(request.args.getlist(k)) > 1 for k in SINGLE_PARAMS):
            return jsonify({"error": "Η παράμετρος πρέπει να δοθεί μία φορά."}), 400

        q = (request.args.get("q") or "").strip()
        category_slug = (request.args.get("category") or "").strip()
        if len(q) > 200 or len(category_slug) > 64:
            return jsonify({"error": "Η αναζήτηση δέχεται έως 200 χαρακτήρες."}), 400
        brands = _parse_multi_param("brand")
        rams = _parse_multi_param("ram")
        storages = _parse_multi_param("storage")
        if (len(brands) > 64 or any(len(b) > 64 for b in brands)
                or len(rams) + len(storages) > 64
                or any(not re.fullmatch(r"[1-9][0-9]{0,5}", n) for n in rams + storages)):
            return jsonify({"error": "Ελέγξτε τις επιλογές μάρκας, μνήμης και αποθήκευσης."}), 400
        if any(request.args.get(k, "0") not in ("0", "1", "true", "false") for k in ("offer", "featured")):
            return jsonify({"error": "Μη έγκυρη επιλογή προσφορών ή προτεινόμενων προϊόντων."}), 400
        offer_only = request.args.get("offer") in ("1", "true")
        featured_only = request.args.get("featured") in ("1", "true")
        sort = request.args.get("sort", "featured")
        if sort not in ("featured", "price-asc", "price-desc"):
            return jsonify({"error": "Επιλέξτε έγκυρη ταξινόμηση."}), 400

        min_price_raw = (request.args.get("minPrice") or "").strip()
        max_price_raw = (request.args.get("maxPrice") or "").strip()

        try:
            min_cents = _parse_price(min_price_raw)
            max_cents = _parse_price(max_price_raw)
        except ValueError:
            return jsonify({"error": "Δώστε μη αρνητικές τιμές με έως 9 ακέραια και 2 δεκαδικά ψηφία."}), 400

        if min_cents is not None and max_cents is not None and min_cents > max_cents:
            return jsonify({"error": "Η ελάχιστη τιμή δεν μπορεί να υπερβαίνει τη μέγιστη τιμή."}), 400

        where_clauses = ["1=1"]
        params: list = []

        active_category = None
        if category_slug:
            cat_row = conn.execute(
                """
                SELECT c.id, c.slug, c.name, c.description, c.icon, p.slug AS parent_slug, p.name AS parent_name
                FROM categories c
                LEFT JOIN categories p ON p.id = c.parent_id
                WHERE c.slug = ?
                """,
                (category_slug,),
            ).fetchone()
            if cat_row is None:
                return jsonify({"error": "Η ζητούμενη κατηγορία δεν βρέθηκε."}), 404

            active_category = {
                "id": cat_row["id"],
                "slug": cat_row["slug"],
                "name": cat_row["name"],
                "description": cat_row["description"],
                "icon": cat_row["icon"],
                "parentSlug": cat_row["parent_slug"],
                "parentName": cat_row["parent_name"],
            }
            where_clauses.append(
                "(c.slug = ? OR p.slug = ?)"
            )
            params.extend([category_slug, category_slug])

        if q:
            # Require every word, in any order. % and _ remain literal characters.
            terms = set(_normalize(q).split())
            if not terms:
                return jsonify({"error": "Δώστε τουλάχιστον έναν όρο αναζήτησης."}), 400

            def matches_catalog(text):
                searchable = _normalize(text)
                return all(term in searchable for term in terms)

            conn.create_function("matches_catalog", 1, matches_catalog)
            where_clauses.append("""
                matches_catalog(p_tbl.title || ' ' || p_tbl.brand || ' ' || p_tbl.sku || ' ' ||
                p_tbl.summary_specs || ' ' || c.name || ' ' || p_tbl.full_title ||
                CASE WHEN c.slug = 'laptops' THEN ' φορητός υπολογιστής φορητοί υπολογιστές λάπτοπ' ELSE '' END)
            """)

        if brands:
            placeholders = ",".join("?" for _ in brands)
            where_clauses.append(f"p_tbl.brand IN ({placeholders})")
            params.extend(brands)

        if rams:
            placeholders = ",".join("?" for _ in rams)
            where_clauses.append(
                f"EXISTS (SELECT 1 FROM product_attributes pa WHERE pa.product_id = p_tbl.id AND pa.attr_key = 'ram_gb' AND pa.filter_value IN ({placeholders}))"
            )
            params.extend(rams)

        if storages:
            placeholders = ",".join("?" for _ in storages)
            where_clauses.append(
                f"EXISTS (SELECT 1 FROM product_attributes pa WHERE pa.product_id = p_tbl.id AND pa.attr_key = 'storage_gb' AND pa.filter_value IN ({placeholders}))"
            )
            params.extend(storages)

        if offer_only:
            where_clauses.append("p_tbl.is_offer = 1")

        if featured_only:
            where_clauses.append("p_tbl.featured = 1")

        if min_cents is not None:
            where_clauses.append("p_tbl.price_cents >= ?")
            params.append(min_cents)

        if max_cents is not None:
            where_clauses.append("p_tbl.price_cents <= ?")
            params.append(max_cents)

        order_sql = "p_tbl.featured DESC, p_tbl.id ASC"
        if sort == "price-asc":
            order_sql = "p_tbl.price_cents ASC, p_tbl.id ASC"
        elif sort == "price-desc":
            order_sql = "p_tbl.price_cents DESC, p_tbl.id ASC"

        sql = f"""
            SELECT
                p_tbl.*,
                c.slug AS category_slug,
                c.name AS category_name,
                p.slug AS parent_slug,
                p.name AS parent_name
            FROM products p_tbl
            JOIN categories c ON c.id = p_tbl.category_id
            LEFT JOIN categories p ON p.id = c.parent_id
            WHERE {' AND '.join(where_clauses)}
            ORDER BY {order_sql}
        """
        rows = conn.execute(sql, params).fetchall()

        product_ids = [r["id"] for r in rows]
        attrs_by_pid: dict[int, list[sqlite3.Row]] = {}
        if product_ids:
            ph = ",".join("?" for _ in product_ids)
            attr_rows = conn.execute(
                f"SELECT * FROM product_attributes WHERE product_id IN ({ph})",
                product_ids,
            ).fetchall()
            for a in attr_rows:
                attrs_by_pid.setdefault(a["product_id"], []).append(a)

        products = [_serialize_product(r, attrs_by_pid.get(r["id"], [])) for r in rows]

        # Build available filters scoped to current category (or all products if none)
        scope_where = "1=1"
        scope_params: list = []
        if category_slug:
            scope_where = "(c.slug = ? OR p.slug = ?)"
            scope_params = [category_slug, category_slug]

        brand_rows = conn.execute(
            f"""
            SELECT DISTINCT p_tbl.brand
            FROM products p_tbl
            JOIN categories c ON c.id = p_tbl.category_id
            LEFT JOIN categories p ON p.id = c.parent_id
            WHERE {scope_where}
            ORDER BY p_tbl.brand ASC
            """,
            scope_params,
        ).fetchall()

        attr_filter_rows = conn.execute(
            f"""
            SELECT DISTINCT pa.attr_key, pa.attr_label, pa.attr_value, pa.filter_value
            FROM product_attributes pa
            JOIN products p_tbl ON p_tbl.id = pa.product_id
            JOIN categories c ON c.id = p_tbl.category_id
            LEFT JOIN categories p ON p.id = c.parent_id
            WHERE {scope_where} AND pa.attr_key IN ('ram_gb', 'storage_gb')
            ORDER BY CAST(pa.filter_value AS INTEGER) ASC, pa.filter_value ASC
            """,
            scope_params,
        ).fetchall()

        ram_options = []
        storage_options = []
        for af in attr_filter_rows:
            entry = {"value": af["filter_value"], "label": af["attr_value"]}
            if af["attr_key"] == "ram_gb" and entry not in ram_options:
                ram_options.append(entry)
            elif af["attr_key"] == "storage_gb" and entry not in storage_options:
                storage_options.append(entry)

        return jsonify(
            {
                "products": products,
                "totalCount": len(products),
                "activeCategory": active_category,
                "availableFilters": {
                    "brands": [r["brand"] for r in brand_rows],
                    "ram": ram_options,
                    "storage": storage_options,
                },
            }
        ), 200

    @bp.get("/api/products/<id_or_sku>")
    def get_product(id_or_sku: str):
        conn: sqlite3.Connection = get_db()
        if not re.fullmatch(r"[A-Za-z0-9.-]{1,64}", id_or_sku):
            return jsonify({"error": "Μη έγκυρος κωδικός προϊόντος."}), 400
        column = "id" if id_or_sku.isdecimal() else "sku"
        row = conn.execute(
            f"""
            SELECT p_tbl.*, c.slug AS category_slug, c.name AS category_name,
                   p.slug AS parent_slug, p.name AS parent_name
            FROM products p_tbl
            JOIN categories c ON c.id = p_tbl.category_id
            LEFT JOIN categories p ON p.id = c.parent_id
            WHERE p_tbl.{column} = ?
            """,
            (id_or_sku.upper(),),
        ).fetchone()

        if row is None:
            return jsonify({"error": "Το ζητούμενο προϊόν δεν βρέθηκε."}), 404

        attrs = conn.execute(
            "SELECT * FROM product_attributes WHERE product_id = ?",
            (row["id"],),
        ).fetchall()

        return jsonify({"product": _serialize_product(row, attrs)}), 200

    return bp
