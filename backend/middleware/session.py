import re
import sqlite3
import uuid
from urllib.parse import urlparse

from flask import g, jsonify, request

SESSION_COOKIE_NAME = "eshop_session"
SESSION_ID_RE = re.compile(r"^[a-f0-9-]{36}$")


def verify_same_origin():
    """Verify same-origin for state-changing requests (CSRF defense-in-depth)."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return None

    origin = request.headers.get("Origin")
    if origin:
        parsed = urlparse(origin)
        if parsed.netloc and parsed.netloc != request.host:
            return jsonify({"error": "Μη εξουσιοδοτημένη προέλευση αιτήματος."}), 403
    return None


def attach_session_cart(conn: sqlite3.Connection):
    """Ensure the request has a valid anonymous session cart in SQLite."""
    raw_sid = request.cookies.get(SESSION_COOKIE_NAME, "")
    session_id = raw_sid if SESSION_ID_RE.match(raw_sid) else str(uuid.uuid4())
    is_new_cookie = session_id != raw_sid

    row = conn.execute(
        "SELECT id, session_id FROM carts WHERE session_id = ?",
        (session_id,),
    ).fetchone()

    if row is None:
        cur = conn.execute(
            "INSERT INTO carts (session_id) VALUES (?)",
            (session_id,),
        )
        conn.commit()
        cart_id = int(cur.lastrowid)
    else:
        cart_id = int(row["id"])

    g.session_id = session_id
    g.cart_id = cart_id
    g.set_session_cookie = is_new_cookie


def apply_session_cookie(response):
    if getattr(g, "set_session_cookie", False) and getattr(g, "session_id", None):
        response.set_cookie(
            SESSION_COOKIE_NAME,
            g.session_id,
            httponly=True,
            samesite="Lax",
            path="/",
            max_age=60 * 60 * 24 * 30,
        )
    return response
