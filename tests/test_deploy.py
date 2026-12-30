"""Exercise Railway's HTTP-to-HTTPS proxy boundary without a network service."""

import sqlite3
from contextlib import closing

import pytest

from deploy.wsgi import create_application

HOST = "shop-test.up.railway.app"
PROXY_URL = f"http://{HOST}"
HEADERS = {"X-Forwarded-Proto": "https", "Origin": f"https://{HOST}"}


@pytest.fixture
def volume(tmp_path, monkeypatch):
    path = tmp_path / "volume" / "eshop.db"
    monkeypatch.setenv("DATABASE_PATH", str(path))
    monkeypatch.setenv("RAILWAY_VOLUME_MOUNT_PATH", str(path.parent))
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_ID", "test-environment")
    monkeypatch.setenv("RAILWAY_PUBLIC_DOMAIN", HOST)
    monkeypatch.delenv("CODESPACE_NAME", raising=False)
    return path


def test_https_cart_through_railway_proxy(volume):
    client = create_application().test_client()
    forwarded = {"base_url": PROXY_URL, "headers": HEADERS}
    response = client.post("/api/cart/items", json={"productId": 1}, **forwarded)
    assert response.status_code == 201
    cookie = client.get_cookie("eshop_session", domain=HOST)
    assert cookie.secure and cookie.http_only and cookie.same_site == "Lax"
    item_id = response.get_json()["cart"]["items"][0]["id"]
    url = f"/api/cart/items/{item_id}"
    changed = client.patch(url, json={"quantity": 2}, **forwarded)
    assert changed.status_code == 200
    assert changed.get_json()["cart"]["summary"]["totalQty"] == 2
    removed = client.delete(url, **forwarded)
    assert removed.status_code == 200
    assert removed.get_json()["cart"]["items"] == []


def test_proxy_does_not_accept_cross_site_cart_changes(volume):
    client = create_application().test_client()
    forged = {**HEADERS, "Origin": "https://other.example", "X-Forwarded-Host": "other.example"}
    response = client.post(
        "/api/cart/items", base_url=PROXY_URL, headers=forged, json={"productId": 1}
    )
    assert response.status_code == 403
    assert "Set-Cookie" not in response.headers
    assert client.get("/", base_url="http://other.example").status_code == 400
    assert client.get("/api/categories", base_url="http://healthcheck.railway.app").status_code == 200


def test_ordinary_http_ignores_forwarded_scheme(volume, monkeypatch):
    monkeypatch.delenv("RAILWAY_ENVIRONMENT_ID")
    client = create_application().test_client()
    response = client.get("/api/cart", base_url=PROXY_URL, headers=HEADERS)
    assert response.status_code == 200
    assert not client.get_cookie("eshop_session", domain=HOST).secure
    response = client.post(
        "/api/cart/items", base_url=PROXY_URL, headers=HEADERS, json={"productId": 1}
    )
    assert response.status_code == 403


def test_restart_keeps_cart_and_seed_data(volume):
    client = create_application().test_client()
    response = client.post(
        "/api/cart/items", base_url=PROXY_URL, headers=HEADERS, json={"productId": 1}
    )
    assert response.status_code == 201
    sid = client.get_cookie("eshop_session", domain=HOST).value
    restarted = create_application().test_client()
    restarted.set_cookie("eshop_session", sid, domain=HOST, secure=True)
    cart = restarted.get("/api/cart", base_url=PROXY_URL, headers=HEADERS)
    assert cart.get_json() == response.get_json()["cart"]
    with closing(sqlite3.connect(volume)) as db:
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert db.execute("SELECT COUNT(*) FROM products").fetchone() == (54,)
        assert db.execute("SELECT COUNT(*) FROM categories").fetchone() == (16,)
        assert db.execute("SELECT COUNT(*) FROM product_attributes").fetchone() == (58,)


@pytest.mark.parametrize("missing", [True, False])
def test_railway_rejects_ephemeral_database(volume, monkeypatch, missing):
    if missing:
        monkeypatch.delenv("RAILWAY_VOLUME_MOUNT_PATH")
    else:
        monkeypatch.setenv("RAILWAY_VOLUME_MOUNT_PATH", str(volume.parent / "other"))
    with pytest.raises(RuntimeError, match="Railway volume"):
        create_application()
    assert not volume.exists()
