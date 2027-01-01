"""Rebuild one anonymous cart in request-local SQLite on a stateless host."""

import secrets
from hashlib import sha256

from flask import g, jsonify, make_response, request
from itsdangerous import BadData, URLSafeTimedSerializer

from backend.middleware.session import SESSION_COOKIE_NAME


class CartConflict(Exception):
    """Another request already changed the stored version."""


def _unavailable():
    return make_response(jsonify(error="Το καλάθι δεν είναι διαθέσιμο. Δοκιμάστε ξανά."), 503)


def configure_cloud_carts(blueprint, get_db, store, signing_key):
    signer = URLSafeTimedSerializer(signing_key, salt="eshop-cart-v1")

    @blueprint.before_request
    def restore():
        try:
            sid = signer.loads(request.cookies.get(SESSION_COOKIE_NAME, ""), max_age=30 * 86400)
        except BadData:
            sid = secrets.token_hex(24)
            g.session_id = signer.dumps(sid)

        # A storage object cannot be used as a login cookie. Empty visits need no write.
        g.cart_key = sha256(sid.encode("ascii")).hexdigest()
        try:
            saved = None if "session_id" in g else store.read(g.cart_key)
        except OSError:
            return _unavailable()

        conn = get_db()
        g.cart_id = conn.execute("INSERT INTO carts(session_id) VALUES (?)", (sid,)).lastrowid
        g.etag = None
        # Keep line IDs stable after deletions, within JavaScript's safe integer range.
        seq = secrets.randbits(46)
        if saved is not None:
            data, g.etag = saved
            seq = data["seq"]
            conn.executemany(
                """INSERT INTO cart_items(cart_id, id, product_id, quantity)
                   SELECT ?, ?, id, ? FROM products WHERE sku = ?""",
                [(g.cart_id, line, qty, sku) for line, sku, qty in data["items"]],
            )
        conn.execute("DELETE FROM sqlite_sequence WHERE name='cart_items'")
        conn.execute("INSERT INTO sqlite_sequence(name,seq) VALUES ('cart_items',?)", (seq,))
        conn.commit()

    @blueprint.after_request
    def persist(response):
        if request.method not in {"POST", "PATCH", "DELETE"} or not 200 <= response.status_code < 300:
            return response
        conn = get_db()
        seq = conn.execute("SELECT seq FROM sqlite_sequence WHERE name='cart_items'").fetchone()[0]
        rows = conn.execute(
            """SELECT ci.id, p.sku, ci.quantity FROM cart_items ci
               JOIN products p ON p.id=ci.product_id WHERE ci.cart_id=? ORDER BY ci.id""",
            (g.cart_id,),
        )
        data = {"seq": seq, "items": [list(row) for row in rows]}
        try:
            store.write(g.cart_key, data, g.etag)
        except CartConflict:
            return make_response(jsonify(error="Το καλάθι άλλαξε σε άλλη καρτέλα. Ανανεώστε τη σελίδα."), 409)
        except OSError:
            return _unavailable()
        return response
