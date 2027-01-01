"""
routes/admin.py — Admin Panel & System Usage Statistics (FR-02, FR-14, NFR-02)
Project: CIS382_Fall2026_Group20_Project (Finance Flow — Milestone 4 Final Release)

Endpoints (strictly protected by @admin_required RBAC):
    - GET    /api/admin/stats            — Platform usage statistics (FR-14)
    - GET    /api/admin/users            — List all user accounts (FR-02)
    - POST   /api/admin/users            — Create a user or admin account (FR-02)
    - PUT    /api/admin/users/<id>       — Edit user details / role (FR-02)
    - DELETE /api/admin/users/<id>       — Delete user account (blocks self-delete)
    - GET    /api/admin/categories       — List default system categories (FR-02)
    - POST   /api/admin/categories       — Add default system category (FR-02)
    - DELETE /api/admin/categories/<id>  — Delete unused default category (FR-02)
"""

from functools import wraps
from flask import Blueprint, jsonify, request
from werkzeug.security import generate_password_hash
from db import execute, query_all, query_one
from routes.auth import get_current_user_id

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")


def admin_required(view_func):
    """Role-based access control decorator allowing only authenticated admins."""
    @wraps(view_func)
    def wrapped(*args, **kwargs):
        uid = get_current_user_id()
        if uid is None:
            return jsonify({"error": "Authentication required."}), 401
        user = query_one("SELECT role FROM users WHERE user_id = %s", (uid,))
        if not user or user.get("role") != "admin":
            return jsonify({"error": "Administrator access required."}), 403
        return view_func(*args, **kwargs)
    return wrapped


def _public_user(row: dict) -> dict:
    return {
        "user_id": int(row["user_id"]),
        "full_name": row["full_name"],
        "email": row["email"],
        "phone": row.get("phone") or "",
        "role": row.get("role") or "user",
        "created_at": str(row.get("created_at") or ""),
    }


@admin_bp.route("/stats", methods=["GET"])
@admin_required
def platform_stats():
    """Return overall system usage metrics across all users (FR-14)."""
    users_row = query_one("SELECT COUNT(*) AS cnt FROM users") or {}
    tx_row = query_one(
        """
        SELECT
            COUNT(*) AS cnt,
            COALESCE(SUM(CASE WHEN type = %s THEN amount ELSE 0 END), 0) AS total_income,
            COALESCE(SUM(CASE WHEN type = %s THEN amount ELSE 0 END), 0) AS total_expenses
        FROM transactions
        """,
        ("income", "expense"),
    ) or {}
    budgets_row = query_one("SELECT COUNT(*) AS cnt FROM budgets") or {}
    cats_row = query_one("SELECT COUNT(*) AS cnt FROM categories WHERE is_default = %s", (True,)) or {}
    alerts_row = query_one("SELECT COUNT(*) AS cnt FROM alerts WHERE is_read = %s", (False,)) or {}

    return jsonify({
        "stats": {
            "total_users": int(users_row.get("cnt") or 0),
            "total_transactions": int(tx_row.get("cnt") or 0),
            "total_budgets": int(budgets_row.get("cnt") or 0),
            "default_categories": int(cats_row.get("cnt") or 0),
            "unread_alerts": int(alerts_row.get("cnt") or 0),
            "total_income_volume": round(float(tx_row.get("total_income") or 0), 2),
            "total_expense_volume": round(float(tx_row.get("total_expenses") or 0), 2),
        }
    }), 200


@admin_bp.route("/users", methods=["GET"])
@admin_required
def list_users():
    rows = query_all(
        "SELECT user_id, full_name, email, phone, role, created_at FROM users ORDER BY user_id ASC"
    )
    return jsonify({"users": [_public_user(r) for r in rows]}), 200


@admin_bp.route("/users", methods=["POST"])
@admin_required
def create_user():
    body = request.get_json(silent=True) or {}
    full_name = (body.get("full_name") or "").strip()
    email = (body.get("email") or "").strip().lower()
    phone = (body.get("phone") or "").strip()
    role = (body.get("role") or "user").strip().lower()
    password = body.get("password") or "demo1234"

    if not full_name:
        return jsonify({"error": "Full name is required."}), 400
    if not email or "@" not in email:
        return jsonify({"error": "Valid email is required."}), 400
    if role not in ("user", "admin"):
        return jsonify({"error": "Role must be 'user' or 'admin'."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters."}), 400

    if query_one("SELECT user_id FROM users WHERE LOWER(email) = %s", (email,)):
        return jsonify({"error": "An account with this email already exists."}), 409

    pwd_hash = generate_password_hash(password, method="pbkdf2:sha256")
    new_id = execute(
        "INSERT INTO users (full_name, email, password_hash, phone, role) VALUES (%s, %s, %s, %s, %s)",
        (full_name, email, pwd_hash, phone, role),
        returning_col="user_id",
    )
    created = query_one(
        "SELECT user_id, full_name, email, phone, role, created_at FROM users WHERE user_id = %s",
        (new_id,),
    )
    return jsonify({"message": "User account created.", "user": _public_user(created)}), 201


@admin_bp.route("/users/<int:target_id>", methods=["PUT"])
@admin_required
def update_user(target_id: int):
    existing = query_one("SELECT user_id, role FROM users WHERE user_id = %s", (target_id,))
    if not existing:
        return jsonify({"error": "User not found."}), 404

    body = request.get_json(silent=True) or {}
    full_name = (body.get("full_name") or "").strip()
    email = (body.get("email") or "").strip().lower()
    phone = (body.get("phone") or "").strip()
    role = (body.get("role") or existing["role"]).strip().lower()

    if not full_name or not email or "@" not in email:
        return jsonify({"error": "Valid full name and email are required."}), 400
    if role not in ("user", "admin"):
        return jsonify({"error": "Role must be 'user' or 'admin'."}), 400

    if existing["role"] == "admin" and role != "admin":
        admin_cnt = query_one("SELECT COUNT(*) AS cnt FROM users WHERE role = %s", ("admin",)) or {}
        if int(admin_cnt.get("cnt") or 0) <= 1:
            return jsonify({"error": "Cannot demote the last remaining administrator."}), 400

    if query_one("SELECT user_id FROM users WHERE LOWER(email) = %s AND user_id != %s", (email, target_id)):
        return jsonify({"error": "Email is already used by another account."}), 409

    execute(
        "UPDATE users SET full_name = %s, email = %s, phone = %s, role = %s WHERE user_id = %s",
        (full_name, email, phone, role, target_id),
    )
    updated = query_one(
        "SELECT user_id, full_name, email, phone, role, created_at FROM users WHERE user_id = %s",
        (target_id,),
    )
    return jsonify({"message": "User account updated.", "user": _public_user(updated)}), 200


@admin_bp.route("/users/<int:target_id>", methods=["DELETE"])
@admin_required
def delete_user(target_id: int):
    if target_id == get_current_user_id():
        return jsonify({"error": "You cannot delete your own active administrator account."}), 400
    if not query_one("SELECT user_id FROM users WHERE user_id = %s", (target_id,)):
        return jsonify({"error": "User not found."}), 404
    execute("DELETE FROM users WHERE user_id = %s", (target_id,))
    return jsonify({"message": "User account deleted.", "user_id": target_id}), 200


@admin_bp.route("/categories", methods=["GET"])
@admin_required
def list_default_categories():
    rows = query_all(
        "SELECT category_id, name, type, is_default FROM categories WHERE is_default = %s ORDER BY name ASC",
        (True,),
    )
    return jsonify({
        "categories": [
            {
                "category_id": int(r["category_id"]),
                "name": r["name"],
                "type": r["type"],
                "is_default": bool(r["is_default"]),
            }
            for r in rows
        ]
    }), 200


@admin_bp.route("/categories", methods=["POST"])
@admin_required
def add_default_category():
    body = request.get_json(silent=True) or {}
    name = (body.get("name") or "").strip()
    cat_type = (body.get("type") or "").strip().lower()
    if not name or len(name) > 60:
        return jsonify({"error": "Category name is required (max 60 chars)."}), 400
    if cat_type not in ("income", "expense"):
        return jsonify({"error": "Category type must be 'income' or 'expense'."}), 400

    if query_one(
        "SELECT category_id FROM categories WHERE is_default = %s AND LOWER(name) = LOWER(%s) AND type = %s",
        (True, name, cat_type),
    ):
        return jsonify({"error": f"Default {cat_type} category '{name}' already exists."}), 409

    new_id = execute(
        "INSERT INTO categories (user_id, name, type, is_default) VALUES (%s, %s, %s, %s)",
        (None, name, cat_type, True),
        returning_col="category_id",
    )
    return jsonify({
        "message": "Default category added.",
        "category": {"category_id": int(new_id), "name": name, "type": cat_type, "is_default": True},
    }), 201


@admin_bp.route("/categories/<int:category_id>", methods=["DELETE"])
@admin_required
def delete_default_category(category_id: int):
    cat = query_one("SELECT category_id, name, is_default FROM categories WHERE category_id = %s", (category_id,))
    if not cat or not bool(cat["is_default"]):
        return jsonify({"error": "Default category not found."}), 404

    in_use = query_one("SELECT COUNT(*) AS cnt FROM transactions WHERE category_id = %s", (category_id,)) or {}
    if int(in_use.get("cnt") or 0) > 0:
        return jsonify({"error": f"Cannot delete '{cat['name']}' because transactions reference it."}), 409

    execute("DELETE FROM categories WHERE category_id = %s AND is_default = %s", (category_id, True))
    return jsonify({"message": "Default category deleted.", "category_id": category_id}), 200
