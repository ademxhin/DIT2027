import os
import sqlite3
import uuid

from flask import g, jsonify, request

SESSION_COOKIE_NAME = "eshop_session"


def _codespace_origin() -> str | None:
    """Use the workspace's own forwarding URL even if the proxy rewrites Host."""
    name = os.environ.get("CODESPACE_NAME")
    if not name:
        return None
    domain = os.environ.get("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", "app.github.dev")
    port = os.environ.get("PORT", "3000")
    return f"https://{name}-{port}.{domain}"


def verify_same_origin():
    """Verify same-origin for state-changing requests (CSRF defense-in-depth)."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return None

    origin = request.headers.get("Origin")
    if origin is not None and origin not in (request.host_url.rstrip("/"), _codespace_origin()):
        if _codespace_origin():
            # Inspect only the forwarding boundary, never cookies or request bodies.
            print("Codespace expected", _codespace_origin(), "received", ascii(origin[:120]),
                  "host", ascii(request.host_url[:120]), "site", ascii(request.headers.get("Sec-Fetch-Site")),
                  "scheme", ascii(request.headers.get("X-Forwarded-Proto")), flush=True)
        return jsonify({"error": "Μη εξουσιοδοτημένη προέλευση αιτήματος."}), 403
    return None


def attach_session_cart(conn: sqlite3.Connection):
    """Ensure the request has a valid anonymous session cart in SQLite."""
    raw_sid = request.cookies.get(SESSION_COOKIE_NAME, "")
    row = None
    if len(raw_sid) == 36 and raw_sid.isascii():
        row = conn.execute(
            "SELECT id FROM carts WHERE session_id = ?", (raw_sid,)
        ).fetchone()
    if row is not None:
        g.cart_id = row["id"]
        return

    # A client may present an expired cookie. Never reuse an unknown ID.
    g.session_id = str(uuid.uuid4())
    cur = conn.execute("INSERT INTO carts (session_id) VALUES (?)", (g.session_id,))
    conn.commit()
    g.cart_id = cur.lastrowid


def apply_session_cookie(response):
    if "session_id" in g:
        forwarded = _codespace_origin()
        response.set_cookie(
            SESSION_COOKIE_NAME,
            g.session_id,
            httponly=True,
            secure=request.is_secure or forwarded == f"https://{request.host}",
            samesite="Lax",
            path="/",
            max_age=60 * 60 * 24 * 30,
        )
    return response
