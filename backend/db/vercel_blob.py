"""Vercel Blob v13. Private, consistent GET and conditional PUT for small carts."""

import json
import re
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from backend.db.cloud_cart import CartConflict


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class PrivateBlobStore:
    def __init__(self, token):
        store_id = token.split("_")[3].lower()
        if not re.fullmatch("[a-z0-9]+", store_id):
            raise ValueError("Invalid Vercel Blob store ID")
        self.origin = f"https://{store_id}.private.blob.vercel-storage.com"
        self.headers = {"Authorization": f"Bearer {token}"}

    def read(self, key):
        # Bypass the delivery cache even immediately after a write on another instance.
        req = Request(f"{self.origin}/carts/{key}.json?cache=0", headers=self.headers)
        try:
            with build_opener(_NoRedirect).open(req, timeout=6) as response:
                etag = response.headers.get("ETag")
                if not etag:
                    raise OSError("Missing cart version")
                return json.load(response), etag
        except HTTPError as exc:
            if exc.code == 404:
                return None
            raise
        except (ValueError, HTTPException) as exc:
            raise OSError("Could not read cart") from exc

    def write(self, key, data, etag):
        params = urlencode({"pathname": f"carts/{key}.json"})
        headers = {
            **self.headers,
            "x-api-version": "13",
            "x-vercel-blob-access": "private",
            "x-add-random-suffix": "0",
            "x-allow-overwrite": "1" if etag else "0",
            "x-content-type": "application/json",
            "x-ttl-days": "30",
        }
        if etag:
            headers["x-if-match"] = etag
        req = Request(f"https://vercel.com/api/blob/?{params}", method="PUT",
                      data=json.dumps(data).encode(), headers=headers)
        try:
            with build_opener(_NoRedirect).open(req, timeout=6) as response:
                response.read()
        except HTTPError as exc:
            if exc.code in (409, 412) or b"precondition_failed" in exc.read(2048):
                raise CartConflict() from exc
            # Two tabs can both observe an empty cart before its very first PUT.
            # Distinguish a create-only collision from a genuine storage failure.
            if etag is None and self.read(key) is not None:
                raise CartConflict() from exc
            raise
        except HTTPException as exc:
            raise OSError("Could not save cart") from exc
