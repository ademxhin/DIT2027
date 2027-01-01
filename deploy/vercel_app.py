"""WSGI entrypoint used only behind the Vercel HTTPS proxy."""
import os

from werkzeug.middleware.proxy_fix import ProxyFix

from app import create_app
from backend.db.vercel_blob import PrivateBlobStore

app = create_app(
    cart_store=PrivateBlobStore(os.environ["BLOB_READ_WRITE_TOKEN"]),
    signing_key=os.environ["CART_SIGNING_KEY"],
)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=0, x_proto=1)
