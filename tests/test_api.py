import sys
import tempfile
from pathlib import Path
import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app import create_app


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
    assert data["totalCount"] >= 2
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

    # Exceeding stock -> 409 (if stock < 10, e.g. product id 2 has stock 8, or test with high qty)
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
