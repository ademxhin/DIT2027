"""Gunicorn application factory for the Railway container."""

import os
from pathlib import Path

from werkzeug.middleware.proxy_fix import ProxyFix

from app import create_app
from backend.db.connection import get_db_path


def create_application():
    if not os.getenv("RAILWAY_ENVIRONMENT_ID"):
        return create_app()

    mount = os.getenv("RAILWAY_VOLUME_MOUNT_PATH")
    if not mount or not get_db_path().resolve().is_relative_to(Path(mount).resolve()):
        raise RuntimeError("Attach a Railway volume at /data and set DATABASE_PATH=/data/eshop.db")

    app = create_app()
    app.config["TRUSTED_HOSTS"] = ["healthcheck.railway.app"]
    if domain := os.getenv("RAILWAY_PUBLIC_DOMAIN"):
        app.config["TRUSTED_HOSTS"].append(domain)
        # Only the Railway edge supplies the HTTPS scheme. Keep the original
        # Host and client address, even if other forwarded headers are present.
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=0, x_proto=1)
    return app
