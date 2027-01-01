import os
from pathlib import Path

from flask import Flask, g, request, send_from_directory
from werkzeug.exceptions import HTTPException

from backend.db.connection import create_connection
from backend.db.init_db import initialize_database
from backend.middleware.session import (
    apply_session_cookie,
    attach_session_cart,
    verify_same_origin,
)
from backend.routes.cart import create_cart_blueprint
from backend.routes.categories import create_categories_blueprint
from backend.routes.products import create_products_blueprint

PUBLIC_DIR = Path(__file__).resolve().parent / "public"


def create_app(db_path: str | Path | None = None, *, cart_store=None, signing_key=None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.json.ensure_ascii = False
    app.config["MAX_CONTENT_LENGTH"] = 4096

    if cart_store is None:
        init_conn = create_connection(db_path)
        try:
            initialize_database(init_conn)
        finally:
            init_conn.close()
    elif not signing_key:
        raise ValueError("Cloud carts require a signing key")

    def get_db():
        if "db" not in g:
            if cart_store is None:
                g.db = create_connection(db_path)
            else:
                # Each invocation gets its own SQLite transaction space.
                g.db = create_connection(":memory:")
                initialize_database(g.db)
        return g.db

    @app.teardown_request
    def close_db(_exc):
        g.pop("session_id", None)
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.before_request
    def before_api_request():
        origin_err = verify_same_origin()
        if origin_err is not None:
            return origin_err

    @app.after_request
    def security_and_session_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if request.path.startswith("/api/cart"):
            response.headers["Cache-Control"] = "private, no-store"
        return apply_session_cookie(response)

    categories_bp = create_categories_blueprint(get_db)
    products_bp = create_products_blueprint(get_db)
    cart_bp = create_cart_blueprint(get_db)

    if cart_store is not None:
        from backend.db.cloud_cart import configure_cloud_carts

        configure_cloud_carts(cart_bp, get_db, cart_store, signing_key)
    else:
        @cart_bp.before_request
        def _ensure_cart():
            attach_session_cart(get_db())

    app.register_blueprint(categories_bp)
    app.register_blueprint(products_bp)
    app.register_blueprint(cart_bp)

    @app.errorhandler(HTTPException)
    def handle_http_error(err):
        # Preserve the status and headers, including Allow for HTTP 405.
        response = err.get_response()
        messages = {
            400: "Μη έγκυρη μορφή δεδομένων αιτήματος.",
            404: "Η ζητούμενη διεύθυνση δεν βρέθηκε.",
            405: "Η μέθοδος HTTP δεν υποστηρίζεται για αυτήν τη διεύθυνση.",
            413: "Το αίτημα υπερβαίνει το όριο των 4096 byte.",
            415: "Απαιτούνται δεδομένα σε μορφή JSON.",
        }
        response.set_data(app.json.dumps({"error": messages.get(err.code, err.name)}))
        response.content_type = "application/json"
        return response

    # A catch-all GET route would turn unsupported API methods into 404s.
    @app.get("/")
    @app.get("/<filename>")
    def serve_static(filename: str = "index.html"):
        return send_from_directory(PUBLIC_DIR, filename)

    @app.get("/css/<path:filename>", defaults={"folder": "css"})
    @app.get("/js/<path:filename>", defaults={"folder": "js"})
    @app.get("/images/<path:filename>", defaults={"folder": "images"})
    @app.get("/fonts/<path:filename>", defaults={"folder": "fonts"})
    def serve_asset(folder: str, filename: str):
        return send_from_directory(PUBLIC_DIR / folder, filename)

    return app


if __name__ == "__main__":
    app = create_app()
    port = int(os.environ.get("PORT", 3000))
    host = os.environ.get("HOST", "0.0.0.0")
    print(f"e-shop.gr server listening on http://{host}:{port}")
    app.run(host=host, port=port, debug=False)
