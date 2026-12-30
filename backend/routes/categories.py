import sqlite3
from flask import Blueprint, jsonify


def create_categories_blueprint(get_db) -> Blueprint:
    bp = Blueprint("categories", __name__)

    @bp.get("/api/categories")
    def list_categories():
        conn: sqlite3.Connection = get_db()
        rows = conn.execute(
            """
            SELECT
                c.id,
                c.slug,
                c.name,
                c.description,
                c.icon,
                c.parent_id,
                c.display_order,
                COUNT(p.id) AS direct_count
            FROM categories c
            LEFT JOIN products p ON p.category_id = c.id
            GROUP BY c.id
            ORDER BY c.parent_id IS NOT NULL, c.display_order ASC, c.id ASC
            """
        ).fetchall()

        by_id: dict[int, dict] = {}
        mains: list[dict] = []

        for r in rows:
            cat = {
                "id": r["id"],
                "slug": r["slug"],
                "name": r["name"],
                "description": r["description"],
                "icon": r["icon"],
                "parentId": r["parent_id"],
                "productCount": r["direct_count"],
                "subcategories": [],
            }
            by_id[cat["id"]] = cat

        for cat in by_id.values():
            pid = cat["parentId"]
            if pid is None:
                mains.append(cat)
            elif pid in by_id:
                by_id[pid]["subcategories"].append(cat)
                by_id[pid]["productCount"] += cat["productCount"]

        return jsonify({"categories": mains}), 200

    return bp
