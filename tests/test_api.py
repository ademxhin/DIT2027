import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app import create_app
from backend.db.connection import create_connection
from backend.db.init_db import initialize_database


@pytest.fixture()
def client():
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "test_eshop.db"
        app = create_app(db_path=db_path)
        app.config["TESTING"] = True
        with app.test_client() as test_client:
            yield test_client, app


def test_categories_returns_all_12_main_categories(client):
    test_client, _ = client
    res = test_client.get("/api/categories")
    assert res.status_code == 200
    data = res.get_json()
    assert len(data["categories"]) == 12

    ypologistes = next(c for c in data["categories"] if c["slug"] == "ypologistes")
    sub_slugs = {s["slug"] for s in ypologistes["subcategories"]}
    assert {"laptops", "desktops", "tablets", "perifereiaka"}.issubset(sub_slugs)


def test_products_maria_task1_filters(client):
    test_client, _ = client
    res = test_client.get(
        "/api/products?category=laptops&ram=16&storage=512&minPrice=500&maxPrice=800"
    )
    assert res.status_code == 200
    data = res.get_json()
    assert data["totalCount"] == 5
    assert {p["priceCents"] for p in data["products"]} == {58900, 61900, 64900, 68900, 72900}
    for p in data["products"]:
        assert p["categorySlug"] == "laptops"
        assert 50000 <= p["priceCents"] <= 80000
        assert p["attributes"]["ram_gb"]["filterValue"] == "16"
        assert p["attributes"]["storage_gb"]["filterValue"] == "512"


def test_products_parent_category_includes_subcategories(client):
    test_client, _ = client
    res = test_client.get("/api/products?category=ypologistes")
    assert res.status_code == 200
    data = res.get_json()
    slugs = {p["categorySlug"] for p in data["products"]}
    assert "laptops" in slugs
    assert "desktops" in slugs


def test_products_validation_and_404(client):
    test_client, _ = client
    bad_price = test_client.get("/api/products?minPrice=900&maxPrice=500")
    assert bad_price.status_code == 400

    unknown_cat = test_client.get("/api/products?category=non-existent")
    assert unknown_cat.status_code == 404

    by_sku = test_client.get("/api/products/PER.924118")
    assert by_sku.status_code == 200
    assert by_sku.get_json()["product"]["sku"] == "PER.924118"

    missing_prod = test_client.get("/api/products/999999")
    assert missing_prod.status_code == 404


def test_cart_crud_and_session_isolation(client):
    test_client, app = client

    # Initially empty
    res = test_client.get("/api/cart")
    assert res.status_code == 200
    assert res.get_json()["summary"]["totalQty"] == 0

    # Add item (Task 2)
    add_res = test_client.post("/api/cart/items", json={"productId": 1, "quantity": 1})
    assert add_res.status_code == 201
    cart = add_res.get_json()["cart"]
    assert cart["summary"]["totalQty"] == 1
    item_id = cart["items"][0]["id"]

    # Update quantity to 2 (Task 3)
    patch_res = test_client.patch(f"/api/cart/items/{item_id}", json={"quantity": 2})
    assert patch_res.status_code == 200
    assert patch_res.get_json()["cart"]["summary"]["totalQty"] == 2

    # Invalid quantity -> 400
    bad_qty = test_client.patch(f"/api/cart/items/{item_id}", json={"quantity": 99})
    assert bad_qty.status_code == 400

    # Different session cannot modify or delete this item
    with app.test_client() as other_client:
        other_patch = other_client.patch(f"/api/cart/items/{item_id}", json={"quantity": 1})
        assert other_patch.status_code == 404
        other_del = other_client.delete(f"/api/cart/items/{item_id}")
        assert other_del.status_code == 404

    # Delete item (Task 3)
    del_res = test_client.delete(f"/api/cart/items/{item_id}")
    assert del_res.status_code == 200
    assert del_res.get_json()["cart"]["summary"]["totalQty"] == 0


def test_maria_complete_workflow(client):
    browser, _ = client
    catalog = browser.get(
        "/api/products?category=laptops&ram=16&storage=512&minPrice=500&maxPrice=800&sort=price-asc"
    ).get_json()
    first = catalog["products"][0]
    product = browser.get(f"/api/products/{first['id']}").get_json()["product"]
    assert product["sku"] == "PER.925309"
    assert "16 GB" in product["specs"]["Μνήμη RAM"]
    assert "512 GB" in product["specs"]["Αποθήκευση"]
    assert product["priceCents"] == 58900
    saved = browser.post("/api/cart/items", json={"productId": first["id"]}).get_json()["cart"]
    url = f"/api/cart/items/{saved['items'][0]['id']}"
    updated = browser.patch(url, json={"quantity": 2}).get_json()["cart"]
    assert updated["items"][0]["unitPriceCents"] == 58900
    assert updated["items"][0]["lineTotalCents"] == 117800
    assert updated["summary"]["totalCents"] == 117800
    assert browser.get("/api/cart").get_json() == updated
    assert browser.delete(url).status_code == 200
    empty = browser.get("/api/cart").get_json()
    assert empty["items"] == [] and empty["summary"]["totalCents"] == 0


@pytest.mark.parametrize("query, expected", [
    ("laptop 16GB", 7), ("16 GB ΦΟΡΗΤΟΣ", 7), ("λαπτοπ", 9),
    # One treadmill lists a 12% incline. A literal % should match only that item.
    ("per.924118", 1), ("ΑΚΟΥΣΤΙΚΑ", 1), ("%", 1), ("_", 0), ("ανύπαρκτο", 0),
])
def test_search(client, query, expected):
    browser, _ = client
    data = browser.get("/api/products", query_string={"q": query}).get_json()
    assert data["totalCount"] == expected


def test_price_inclusive_cents_and_multiple_filters(client):
    browser, _ = client
    exact = browser.get("/api/products?minPrice=499,90&maxPrice=499.9").get_json()
    assert [p["sku"] for p in exact["products"]] == ["PER.924118"]
    data = browser.get(
        "/api/products?category=laptops&brand=HP,Lenovo&brand=Dell&ram=16&ram=8"
        "&storage=512&minPrice=600&maxPrice=800&sort=price-desc"
    ).get_json()
    assert [p["priceCents"] for p in data["products"]] == [72900, 68900, 64900, 61900]
    for param, key in [("offer", "isOffer"), ("featured", "featured")]:
        items = browser.get(f"/api/products?{param}=1").get_json()["products"]
        assert items and all(p[key] for p in items)


@pytest.mark.parametrize("query", [
    "minPrice=inf", "maxPrice=1e300", "minPrice=-0.01", "maxPrice=1.111",
    "minPrice=10&minPrice=11", "sort=discount", "ram=0", "storage=-1",
    "offer=maybe", "featured=2", "q=" + "a" * 201, "minPrices=50",
])
def test_invalid_catalog_parameters(client, query):
    browser, _ = client
    response = browser.get(f"/api/products?{query}")
    assert response.status_code == 400 and response.get_json()["error"]


@pytest.mark.parametrize("body", [
    [1], "invalid", {"productId": True}, {"productId": 2**64},
    {"productId": 1, "quantity": 1.9}, {"productId": 1, "quantity": False},
    {"productId": 1, "quantity": 0}, {"productId": 1, "quantity": "2.5"},
    {"productId": 1, "priceCents": 1},
])
def test_invalid_cart_payload_does_not_mutate(client, body):
    browser, _ = client
    response = browser.post("/api/cart/items", json=body)
    assert response.status_code == 400 and response.get_json()["error"]
    assert browser.get("/api/cart").get_json()["items"] == []


def test_invalid_request_messages_and_status_codes(client):
    browser, _ = client
    url = "/api/cart/items"
    checks = [
        (browser.post(url, data="{", content_type="application/json"), 400),
        (browser.post(url, data="1"), 415),
        (browser.post(url, data=" " * 4097, content_type="application/json"), 413),
        (browser.post(url, json={"productId": 999999}), 404),
        (browser.patch(url + "/1", json=[{"quantity": 1}]), 400),
        (browser.delete(url + "/" + "9" * 50), 400),
        (browser.get("/api/products/" + "9" * 50), 404),
        (browser.get("/api/unknown"), 404),
    ]
    for response, status in checks:
        assert response.status_code == status and response.get_json()["error"]
    wrong_method = browser.get(url)
    assert wrong_method.status_code == 405 and "POST" in wrong_method.headers["Allow"]
    assert wrong_method.is_json


def test_stock_and_quantity_limits_are_cumulative(client):
    browser, _ = client
    url = "/api/cart/items"
    assert browser.post(url, json={"productId": 2, "quantity": 7}).status_code == 201
    response = browser.post(url, json={"productId": 2})
    assert response.status_code == 200
    items = response.get_json()["cart"]["items"]
    assert len(items) == 1 and items[0]["quantity"] == 8
    assert browser.post(url, json={"productId": 2}).status_code == 409
    assert browser.patch(f"{url}/{items[0]['id']}", json={"quantity": 9}).status_code == 409
    assert browser.post(url, json={"productId": 1, "quantity": 10}).status_code == 201
    assert browser.post(url, json={"productId": 1}).status_code == 400
    assert browser.get("/api/cart").get_json()["summary"]["totalQty"] == 18


def test_parallel_cart_additions_use_one_row(client):
    browser, app = client
    browser.get("/api/cart")
    sid = browser.get_cookie("eshop_session").value

    def add_one(_):
        tab = app.test_client()
        tab.set_cookie("eshop_session", sid)
        return tab.post("/api/cart/items", json={"productId": 1}).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert sorted(pool.map(add_one, range(4))) == [200, 200, 200, 201]
    items = browser.get("/api/cart").get_json()["items"]
    assert len(items) == 1 and items[0]["quantity"] == 4


def test_origin_cookie_and_cache_headers(client, monkeypatch):
    browser, _ = client
    browser.set_cookie("eshop_session", "a" * 36)
    res = browser.get("/api/cart", base_url="https://localhost")
    cookie = res.headers["Set-Cookie"]
    assert "a" * 36 not in cookie
    assert all(flag in cookie for flag in ("HttpOnly", "SameSite=Lax", "Secure"))
    assert "no-store" in res.headers["Cache-Control"]
    monkeypatch.setenv("CODESPACE_NAME", "demo")
    monkeypatch.setenv("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", "app.github.dev")
    monkeypatch.setenv("PORT", "3000")
    url = "/api/cart/items"
    for origin in ("null", "https://other.example", "https://other-3000.app.github.dev"):
        res = browser.post(url, json={"productId": 1}, headers={"Origin": origin})
        assert res.status_code == 403
    res = browser.post(url, json={"productId": 1}, headers={"Origin": "https://demo-3000.app.github.dev"})
    assert res.status_code == 201


def test_codespace_private_https_forwarding(client, monkeypatch):
    browser, _ = client
    monkeypatch.setenv("CODESPACE_NAME", "demo")
    monkeypatch.setenv("PORT", "3000")
    # GitHub rewrites Origin and Host to localhost but keeps the external protocol.
    proxy = {
        "base_url": "http://localhost:3000",
        "headers": {"X-Forwarded-Proto": "https", "Sec-Fetch-Site": "same-origin"},
    }
    initial = browser.get("/api/cart", **proxy)
    assert "Secure" in initial.headers["Set-Cookie"]
    proxy["headers"].update({"Origin": "https://localhost:3000", "X-Requested-With": "fetch"})
    added = browser.post("/api/cart/items", json={"productId": 2}, **proxy)
    assert added.status_code == 201
    url = f"/api/cart/items/{added.get_json()['cart']['items'][0]['id']}"
    assert browser.patch(url, json={"quantity": 2}, **proxy).status_code == 200
    assert browser.delete(url, **proxy).status_code == 200


def test_codespace_rejects_unrelated_or_untrusted_forwarding(client, monkeypatch):
    browser, _ = client
    monkeypatch.setenv("CODESPACE_NAME", "demo")
    monkeypatch.setenv("PORT", "3000")
    headers = {"X-Forwarded-Proto": "https", "Origin": "https://localhost:3000",
               "Sec-Fetch-Site": "same-origin", "X-Requested-With": "fetch"}
    for override in [
        {"Origin": "https://other-3000.app.github.dev"},
        {"Origin": "https://localhost:5000"},
        {"Sec-Fetch-Site": "cross-site"},
        {"Sec-Fetch-Site": "same-site"},
        {"X-Forwarded-Proto": "http"},
        {"X-Requested-With": ""},
    ]:
        response = browser.post("/api/cart/items", base_url="http://localhost:3000",
                                headers={**headers, **override}, json={"productId": 2})
        assert response.status_code == 403
        assert "Set-Cookie" not in response.headers
    monkeypatch.delenv("CODESPACE_NAME")
    direct = browser.post("/api/cart/items", base_url="http://localhost:3000",
                          headers=headers, json={"productId": 2})
    assert direct.status_code == 403


def test_public_files_and_private_paths(client):
    browser, _ = client
    for path in ("/", "/index.html", "/products.html", "/product.html", "/cart.html",
                 "/js/api.js", "/css/styles.css", "/images/categories/laptops.svg"):
        with browser.get(path) as res:
            assert res.status_code == 200, path
            assert res.headers["X-Content-Type-Options"] == "nosniff"
    for path in ("/app.py", "/backend/data/eshop.db", "/backend/db/schema.sql",
                 "/.env", "/README.md", "/js/../../app.py"):
        assert browser.get(path).status_code == 404


def test_seed_is_idempotent_and_preserves_cart(tmp_path):
    path = tmp_path / "seed.db"
    app = create_app(path)
    browser = app.test_client()
    browser.post("/api/cart/items", json={"productId": 2})
    with closing(create_connection(path)) as conn:
        conn.execute("DELETE FROM products WHERE id = 1")
        conn.commit()
        initialize_database(conn)
        initialize_database(conn)
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert conn.execute("SELECT COUNT(*) FROM products").fetchone()[0] == 54
        assert conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0] == 16
        assert conn.execute("SELECT COUNT(*) FROM product_attributes").fetchone()[0] == 58
    assert browser.get("/api/cart").get_json()["items"][0]["productId"] == 2
