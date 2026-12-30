import sqlite3
from flask import Blueprint, g, jsonify, request

MAX_ITEM_QTY = 10


def _build_cart_payload(conn: sqlite3.Connection, cart_id: int) -> dict:
    rows = conn.execute(
        """
        SELECT
            ci.id AS cart_item_id,
            ci.quantity,
            p.id AS product_id,
            p.sku,
            p.brand,
            p.short_title,
            p.title,
            p.summary_specs,
            p.price_cents,
            p.stock_qty,
            p.image_url,
            c.slug AS category_slug,
            c.name AS category_name
        FROM cart_items ci
        JOIN products p ON p.id = ci.product_id
        JOIN categories c ON c.id = p.category_id
        WHERE ci.cart_id = ?
        ORDER BY ci.id ASC
        """,
        (cart_id,),
    ).fetchall()

    items = []
    total_qty = 0
    subtotal_cents = 0

    for r in rows:
        qty = int(r["quantity"])
        unit_cents = int(r["price_cents"])
        line_cents = qty * unit_cents
        total_qty += qty
        subtotal_cents += line_cents

        items.append(
            {
                "id": r["cart_item_id"],
                "productId": r["product_id"],
                "sku": r["sku"],
                "brand": r["brand"],
                "shortTitle": r["short_title"],
                "title": r["title"],
                "summarySpecs": r["summary_specs"],
                "categorySlug": r["category_slug"],
                "categoryName": r["category_name"],
                "quantity": qty,
                "unitPriceCents": unit_cents,
                "lineTotalCents": line_cents,
                "stockQty": r["stock_qty"],
                "imageUrl": r["image_url"],
            }
        )

    shipping_cents = 0
    return {
        "items": items,
        "summary": {
            "totalQty": total_qty,
            "subtotalCents": subtotal_cents,
            "shippingCents": shipping_cents,
            "totalCents": subtotal_cents + shipping_cents,
        },
    }


def _parse_positive_int(value) -> int | None:
    # Do not truncate decimals or coerce JSON true to 1. SQLite IDs are signed 64-bit.
    if isinstance(value, str) and len(value) <= 19 and value.isascii() and value.isdecimal():
        value = int(value)
    if type(value) is int and 1 <= value <= 2**63 - 1:
        return value
    return None


def create_cart_blueprint(get_db) -> Blueprint:
    bp = Blueprint("cart", __name__)

    @bp.get("/api/cart")
    def get_cart():
        conn: sqlite3.Connection = get_db()
        return jsonify(_build_cart_payload(conn, g.cart_id)), 200

    @bp.post("/api/cart/items")
    def add_cart_item():
        conn: sqlite3.Connection = get_db()
        body = request.get_json()
        if not isinstance(body, dict) or body.keys() - {"productId", "quantity"}:
            return jsonify({"error": "Δώστε αναγνωριστικό προϊόντος και προαιρετικά ποσότητα."}), 400

        product_id = _parse_positive_int(body.get("productId"))
        quantity = _parse_positive_int(body.get("quantity", 1))

        if product_id is None:
            return jsonify({"error": "Μη έγκυρο αναγνωριστικό προϊόντος."}), 400
        if quantity is None or quantity > MAX_ITEM_QTY:
            return jsonify({"error": f"Η ποσότητα πρέπει να είναι από 1 έως {MAX_ITEM_QTY} τεμάχια."}), 400

        # Lock before reading the existing quantity to avoid lost concurrent additions.
        # On any early error the request teardown closes the connection and rolls back.
        conn.execute("BEGIN IMMEDIATE")
        product = conn.execute(
            "SELECT id, short_title, stock_qty FROM products WHERE id = ?",
            (product_id,),
        ).fetchone()
        if product is None:
            return jsonify({"error": "Το προϊόν δεν βρέθηκε στον κατάλογο."}), 404

        existing = conn.execute(
            "SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ?",
            (g.cart_id, product_id),
        ).fetchone()

        new_qty = (int(existing["quantity"]) + quantity) if existing else quantity
        if new_qty > MAX_ITEM_QTY:
            return jsonify(
                {"error": f"Μέγιστη επιτρεπτή ποσότητα ανά προϊόν είναι {MAX_ITEM_QTY} τεμάχια."}
            ), 400
        if new_qty > int(product["stock_qty"]):
            return jsonify(
                {"error": f"Δεν υπάρχει επαρκές απόθεμα (διαθέσιμα: {product['stock_qty']})."}
            ), 409

        if existing:
            conn.execute(
                "UPDATE cart_items SET quantity = ? WHERE id = ?",
                (new_qty, existing["id"]),
            )
            status_code = 200
        else:
            conn.execute(
                "INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)",
                (g.cart_id, product_id, new_qty),
            )
            status_code = 201

        conn.execute(
            "UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (g.cart_id,),
        )
        conn.commit()

        cart_payload = _build_cart_payload(conn, g.cart_id)
        return jsonify(
            {
                "message": f"Το προϊόν «{product['short_title']}» προστέθηκε στο καλάθι.",
                "cart": cart_payload,
            }
        ), status_code

    @bp.patch("/api/cart/items/<item_id>")
    def update_cart_item(item_id: str):
        conn: sqlite3.Connection = get_db()
        item_id = _parse_positive_int(item_id)
        if item_id is None:
            return jsonify({"error": "Μη έγκυρο αναγνωριστικό γραμμής καλαθιού."}), 400
        body = request.get_json()
        if not isinstance(body, dict) or body.keys() != {"quantity"}:
            return jsonify({"error": "Δώστε μόνο τη νέα ποσότητα."}), 400
        quantity = _parse_positive_int(body.get("quantity"))

        if quantity is None or quantity > MAX_ITEM_QTY:
            return jsonify({"error": f"Η ποσότητα πρέπει να είναι από 1 έως {MAX_ITEM_QTY} τεμάχια."}), 400

        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            """
            SELECT ci.id, p.short_title, p.stock_qty
            FROM cart_items ci
            JOIN products p ON p.id = ci.product_id
            WHERE ci.id = ? AND ci.cart_id = ?
            """,
            (item_id, g.cart_id),
        ).fetchone()
        if row is None:
            return jsonify({"error": "Το προϊόν δεν βρέθηκε στο καλάθι σας."}), 404

        if quantity > int(row["stock_qty"]):
            return jsonify(
                {"error": f"Δεν υπάρχει επαρκές απόθεμα (διαθέσιμα: {row['stock_qty']})."}
            ), 409

        conn.execute("UPDATE cart_items SET quantity = ? WHERE id = ?", (quantity, item_id))
        conn.execute(
            "UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (g.cart_id,),
        )
        conn.commit()

        return jsonify(
            {
                "message": f"Η ποσότητα για «{row['short_title']}» ενημερώθηκε σε {quantity}.",
                "cart": _build_cart_payload(conn, g.cart_id),
            }
        ), 200

    @bp.delete("/api/cart/items/<item_id>")
    def delete_cart_item(item_id: str):
        conn: sqlite3.Connection = get_db()
        item_id = _parse_positive_int(item_id)
        if item_id is None:
            return jsonify({"error": "Μη έγκυρο αναγνωριστικό γραμμής καλαθιού."}), 400
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute(
            """
            SELECT ci.id, p.short_title
            FROM cart_items ci
            JOIN products p ON p.id = ci.product_id
            WHERE ci.id = ? AND ci.cart_id = ?
            """,
            (item_id, g.cart_id),
        ).fetchone()
        if row is None:
            return jsonify({"error": "Το προϊόν δεν βρέθηκε στο καλάθι σας."}), 404

        conn.execute("DELETE FROM cart_items WHERE id = ? AND cart_id = ?", (item_id, g.cart_id))
        conn.execute(
            "UPDATE carts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (g.cart_id,),
        )
        conn.commit()

        return jsonify(
            {
                "message": f"Το προϊόν «{row['short_title']}» αφαιρέθηκε από το καλάθι.",
                "cart": _build_cart_payload(conn, g.cart_id),
            }
        ), 200

    return bp
