import os
from pathlib import Path

from flask import Flask, g, jsonify, send_from_directory
from werkzeug.exceptions import BadRequest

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


def create_app(db_path: str | Path | None = None) -> Flask:
    app = Flask(__name__, static_folder=str(PUBLIC_DIR), static_url_path="")
    app.config["JSON_AS_ASCII"] = False

    # Initialize schema and seed sample data on startup (idempotent)
    init_conn = create_connection(db_path)
    try:
        initialize_database(init_conn)
    finally:
        init_conn.close()

    def get_db():
        if "db" not in g:
            g.db = create_connection(db_path)
        return g.db

    @app.teardown_appcontext
    def close_db(_exc):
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
        return apply_session_cookie(response)

    categories_bp = create_categories_blueprint(get_db)
    products_bp = create_products_blueprint(get_db)
    cart_bp = create_cart_blueprint(get_db)

    @cart_bp.before_request
    def _ensure_cart():
        attach_session_cart(get_db())

    app.register_blueprint(categories_bp)
    app.register_blueprint(products_bp)
    app.register_blueprint(cart_bp)

    @app.errorhandler(BadRequest)
    def handle_bad_request(_err):
        return jsonify({"error": "Μη έγκυρη μορφή δεδομένων αιτήματος."}), 400

    @app.route("/api/<path:_unknown>", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def api_not_found(_unknown):
        return jsonify({"error": "Το ζητούμενο API endpoint δεν βρέθηκε."}), 404

    @app.route("/")
    def serve_index():
        return send_from_directory(PUBLIC_DIR, "index.html")

    @app.route("/<path:filename>")
    def serve_static(filename: str):
        target = (PUBLIC_DIR / filename).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            return jsonify({"error": "Η σελίδα δεν βρέθηκε."}), 404
        return send_from_directory(PUBLIC_DIR, filename)

    return app


if __name__ == "__main__":
    app = create_app()
    port = int(os.environ.get("PORT", 3000))
    host = os.environ.get("HOST", "0.0.0.0")
    print(f"e-shop.gr server listening on http://{host}:{port}")
    app.run(host=host, port=port, debug=False)
