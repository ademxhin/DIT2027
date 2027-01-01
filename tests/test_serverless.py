"""Exercise separate Flask instances sharing only a versioned cart store."""

from copy import deepcopy
from io import BytesIO
from urllib.error import HTTPError

import pytest

from app import create_app
from backend.db.cloud_cart import CartConflict
from backend.db.vercel_blob import PrivateBlobStore


class MemoryStore:
    def __init__(self):
        self.records = {}

    def read(self, key):
        return deepcopy(self.records.get(key))

    def write(self, key, data, etag):
        current = self.records.get(key)
        if etag != (current[1] if current else None):
            raise CartConflict()
        self.records[key] = (deepcopy(data), str(int(etag or 0) + 1))


def browser(store, cookie=None):
    app = create_app(cart_store=store, signing_key="test-secret")
    app.testing = True
    client = app.test_client()
    if cookie:
        client.set_cookie("eshop_session", cookie)
    return client


def add(client, product_id):
    result = client.post("/api/cart/items", json={"productId": product_id})
    assert result.status_code == 201
    return result.get_json()["cart"]["items"][-1]["id"]


def test_cart_survives_cold_starts_with_nonconsecutive_line_ids():
    store = MemoryStore()
    first = browser(store)
    assert first.get("/api/cart").get_json()["items"] == []
    assert not store.records
    sid = first.get_cookie("eshop_session").value
    removed = add(first, 1)
    kept = add(first, 2)
    assert first.delete(f"/api/cart/items/{removed}").status_code == 200

    second = browser(store, sid)
    result = second.patch(f"/api/cart/items/{kept}", json={"quantity": 2})
    assert result.status_code == 200
    cart = browser(store, sid).get("/api/cart").get_json()
    assert cart == result.get_json()["cart"]
    assert cart["summary"]["totalCents"] == 137800
    assert [(item["id"], item["productId"]) for item in cart["items"]] == [(kept, 2)]


def test_sessions_and_tampered_cookies_are_isolated():
    store = MemoryStore()
    owner = browser(store)
    line = add(owner, 2)
    sid = owner.get_cookie("eshop_session").value
    forged = ("a" if sid[0] != "a" else "b") + sid[1:]
    other = browser(store, forged)
    assert other.get("/api/cart").get_json()["items"] == []
    assert other.get_cookie("eshop_session").value not in (sid, forged)
    assert other.delete(f"/api/cart/items/{line}").status_code == 404
    add(other, 1)
    assert owner.get("/api/cart").get_json()["items"][0]["productId"] == 2
    assert len(store.records) == 2


@pytest.mark.parametrize("operation, error, status", [
    ("read", OSError, 503),
    ("write", OSError, 503),
    ("write", CartConflict, 409),
])
def test_store_errors_do_not_report_success_or_lose_items(monkeypatch, operation, error, status):
    store = MemoryStore()
    client = browser(store)
    line = add(client, 2)

    def fail(*args, **kwargs):
        raise error()

    with monkeypatch.context() as patch:
        patch.setattr(store, operation, fail)
        result = client.delete(f"/api/cart/items/{line}")
        assert result.status_code == status
        assert result.get_json()["error"]
    assert client.get("/api/cart").get_json()["items"][0]["id"] == line


def test_invalid_requests_never_write():
    store = MemoryStore()
    client = browser(store)
    url = "/api/cart/items"
    assert client.post(url, json={"productId": 2, "quantity": 11}).status_code == 400
    assert client.post(url, json={"productId": 2, "priceCents": 1}).status_code == 400
    assert client.post(url, json={"productId": 999999}).status_code == 404
    assert not store.records


@pytest.mark.parametrize("existing", [True, False])
def test_two_first_writes_distinguish_conflict_from_outage(monkeypatch, existing):
    store = PrivateBlobStore("vercel_blob_rw_example_placeholder")
    key = "a" * 64

    def reject(request, timeout):
        assert request.get_method() == "PUT"
        assert request.get_header("X-allow-overwrite") == "0"
        assert request.get_header("X-vercel-blob-access") == "private"
        raise HTTPError(request.full_url, 400, "Rejected", {}, BytesIO(b"{}"))

    monkeypatch.setattr("urllib.request.OpenerDirector.open", lambda _, *a, **kw: reject(*a, **kw))
    monkeypatch.setattr(store, "read", lambda _: ({}, "other-tab") if existing else None)
    with pytest.raises(CartConflict if existing else HTTPError):
        store.write(key, {"items": [], "seq": 0}, None)
