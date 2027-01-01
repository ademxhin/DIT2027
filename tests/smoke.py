"""Check a running seeded shop. Usage: python tests/smoke.py [https://shop.example]"""

import argparse
import json
from http.cookiejar import CookieJar
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import HTTPCookieProcessor, HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def check(condition, message):
    if not condition:
        raise SystemExit(f"FAIL: {message}")


class Session:
    def __init__(self, origin):
        self.origin = origin
        self.cookies = CookieJar()
        self.client = build_opener(NoRedirect(), HTTPCookieProcessor(self.cookies))

    def request(self, path, method="GET", body=None):
        data = None if body is None else json.dumps(body).encode()
        headers = {"Origin": self.origin, "Content-Type": "application/json"} if method != "GET" else {}
        req = Request(self.origin + path, data, headers, method=method)
        expected = 201 if method == "POST" else 200
        with self.client.open(req, timeout=45) as response:
            check(response.status == expected, f"{method} {path}: HTTP {response.status}")
            mime = response.headers.get_content_type()
            if path.startswith("/api/"):
                check(mime == "application/json", f"{path}: expected JSON")
                return json.load(response)
            check(mime == "text/html", f"{path}: expected HTML")
            return response.read().decode()

    def verify_cookie(self):
        cookies = [c for c in self.cookies if c.name == "eshop_session"]
        check(len(cookies) == 1, "missing or ambiguous session cookie")
        check(cookies[0].secure == self.origin.startswith("https://"), "cookie Secure flag")


def cart_state(cart, qty):
    items, summary = cart["items"], cart["summary"]
    check(len(items) == int(qty > 0), "unexpected cart lines")
    if qty:
        check(items[0]["productId"] == 2 and items[0]["quantity"] == qty, "unexpected cart item")
    check(summary["totalQty"] == qty and summary["totalCents"] == qty * 68900, "cart totals")


def run(origin):
    a, b = Session(origin), Session(origin)
    for path, element in [
        ("/", "hero-laptops"),
        ("/products.html?category=laptops", "products-grid"),
        ("/product.html?id=2", "pdp-add-btn"),
        ("/cart.html", "cart-items-list"),
    ]:
        check(f'id="{element}"' in a.request(path), f"unexpected page at {path}")
    categories = a.request("/api/categories")["categories"]
    check(len(categories) == 12 and sum(len(c["subcategories"]) for c in categories) == 4, "categories")
    path = "/api/products?category=laptops"
    for suffix, count in [("", 9), ("&ram=16", 7), ("&storage=512", 6), ("&minPrice=500&maxPrice=800", 5)]:
        path += suffix
        data = a.request(path)
        check(data["totalCount"] == len(data["products"]) == count, f"expected {count} laptops")
    product = a.request("/api/products/2")["product"]
    check(product["sku"] == "PER.924205" and product["priceCents"] == 68900, "Lenovo details")
    check(any(p["id"] == 2 for p in data["products"]), "Lenovo missing from filtered list")
    print("PASS 4 pages | 12+4 categories | laptops 9 -> 7 -> 6 -> 5 | PER.924205 EUR 689")

    for session in (a, b):
        cart_state(session.request("/api/cart"), 0)
        session.verify_cookie()
    added = a.request("/api/cart/items", "POST", {"productId": 2, "quantity": 1})["cart"]
    line = f"/api/cart/items/{int(added['items'][0]['id'])}"
    try:
        cart_state(added, 1)
        cart_state(a.request(line, "PATCH", {"quantity": 2})["cart"], 2)
        cart_state(a.request("/api/cart"), 2)
        cart_state(b.request("/api/cart"), 0)
    finally:
        cart_state(a.request(line, "DELETE")["cart"], 0)
    cart_state(a.request("/api/cart"), 0)
    print(f"PASS cart 0 -> 1 -> 2 -> 0 | isolated sessions | Secure={origin.startswith('https://')}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", nargs="?", default="http://127.0.0.1:3000")
    url = parser.parse_args().origin.rstrip("/")
    try:
        parts = urlsplit(url)
        local = parts.hostname in ("127.0.0.1", "localhost", "::1")
        check(parts.scheme == "https" or (local and parts.scheme == "http"), "use HTTPS outside localhost")
        check(parts.hostname and parts.username is None and url == f"{parts.scheme}://{parts.netloc}",
              "provide a bare site origin without credentials, path, query or fragment")
        run(url)
    except (URLError, OSError, ValueError, KeyError, IndexError, TypeError) as exc:
        raise SystemExit(f"FAIL: {type(exc).__name__} (HTTP {getattr(exc, 'code', 'n/a')})") from None
