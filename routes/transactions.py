"""
routes/transactions.py — Transactions, Categories & Calculation Form #1 API
Owner: Mohamad Saif-Aldeen Mohamad Issa (Student ID: 2023902081)
Project: CIS382_Fall2026_Group20_Project (Finance Flow — Milestone 3)

Implements:
    - Categories CRUD:
        * GET    /api/categories       — list default + user's custom categories
        * POST   /api/categories       — create a custom category for logged-in user
        * DELETE /api/categories/<id>  — delete user's own custom category
    - Transactions CRUD:
        * GET    /api/transactions          — list user's transactions + Calc Form #1 summary
        * GET    /api/transactions/summary  — Calculation Form #1 summary directly from SQL
        * POST   /api/transactions          — create transaction for logged-in user
        * PUT    /api/transactions/<id>     — update user's transaction & refresh updated_at
        * DELETE /api/transactions/<id>     — delete user's transaction

Uses Zakaria's shared db.py (%s placeholders compatible with SQLite & PostgreSQL)
and routes/auth.py (get_current_user_id, @login_required).
"""

import math
from datetime import datetime
from flask import Blueprint, jsonify, request
from db import execute, query_all, query_one
from routes.auth import get_current_user_id, login_required

transactions_bp = Blueprint("transactions", __name__)

VALID_TYPES = ("income", "expense")
MAX_AMOUNT = 9999999999.99

_TX_SELECT_JOIN = """
    SELECT
        t.transaction_id,
        t.user_id,
        t.category_id,
        c.name AS category_name,
        c.type AS category_type,
        t.type,
        t.amount,
        t.transaction_date,
        t.description,
        t.created_at,
        t.updated_at
    FROM transactions t
    JOIN categories c ON t.category_id = c.category_id
"""


def _to_float(value) -> float:
    """Convert Decimal/numeric SQL values cleanly to JSON-safe floats rounded to 2 decimals."""
    return round(float(value or 0), 2)


def _to_iso_date(value) -> str:
    """Normalize SQLite strings and PostgreSQL datetime.date values to YYYY-MM-DD."""
    if value is None:
        return ""
    if hasattr(value, "isoformat"):
        return value.isoformat()[:10]
    return str(value)[:10]


def _to_iso_timestamp(value) -> str:
    """Normalize SQLite timestamp strings and PostgreSQL datetime objects."""
    if value is None:
        return ""
    if hasattr(value, "isoformat"):
        return value.isoformat(sep=" ", timespec="seconds")
    return str(value)


def _serialize_category(row: dict) -> dict:
    return {
        "category_id": int(row["category_id"]),
        "user_id": int(row["user_id"]) if row.get("user_id") is not None else None,
        "name": row["name"],
        "type": row["type"],
        "is_default": bool(row["is_default"]),
    }


def _serialize_transaction(row: dict) -> dict:
    return {
        "transaction_id": int(row["transaction_id"]),
        "user_id": int(row["user_id"]),
        "category_id": int(row["category_id"]),
        "category_name": row.get("category_name") or "",
        "category_type": row.get("category_type") or row["type"],
        "type": row["type"],
        "amount": _to_float(row["amount"]),
        "transaction_date": _to_iso_date(row["transaction_date"]),
        "description": row["description"],
        "created_at": _to_iso_timestamp(row.get("created_at")),
        "updated_at": _to_iso_timestamp(row.get("updated_at")),
    }


def _query_category_breakdown(user_id: int, tx_type: str) -> list[dict]:
    """Aggregate SQL totals and percentage shares per category for a given type."""
    rows = query_all(
        """
        SELECT
            c.category_id,
            c.name AS category_name,
            t.type,
            COUNT(t.transaction_id) AS transaction_count,
            COALESCE(SUM(t.amount), 0) AS total_amount,
            COALESCE(
                ROUND(
                    COALESCE(SUM(t.amount), 0) * 100.0 /
                    NULLIF((SELECT SUM(amount) FROM transactions WHERE user_id = %s AND type = %s), 0),
                    2
                ),
                0
            ) AS percentage
        FROM transactions t
        JOIN categories c ON t.category_id = c.category_id
        WHERE t.user_id = %s AND t.type = %s
        GROUP BY c.category_id, c.name, t.type
        ORDER BY total_amount DESC, c.name ASC
        """,
        (user_id, tx_type, user_id, tx_type),
    )
    return [
        {
            "category_id": int(r["category_id"]),
            "category_name": r["category_name"],
            "name": r["category_name"],
            "type": r["type"],
            "transaction_count": int(r["transaction_count"] or 0),
            "total_amount": _to_float(r["total_amount"]),
            "amount": _to_float(r["total_amount"]),
            "percentage": _to_float(r["percentage"]),
        }
        for r in rows
    ]


def _build_calc_form_1_summary(user_id: int) -> dict:
    """
    Calculation Form #1 (Owner: Mohamad):
    Computes Total Income, Total Expenses, Net Balance (Income - Expenses),
    and Category Breakdown (amount + % share) directly from SQL.
    """
    kpi_row = query_one(
        """
        SELECT
            COALESCE(SUM(CASE WHEN type = %s THEN amount ELSE 0 END), 0) AS total_income,
            COALESCE(SUM(CASE WHEN type = %s THEN amount ELSE 0 END), 0) AS total_expenses,
            COALESCE(SUM(CASE WHEN type = %s THEN amount ELSE -amount END), 0) AS net_balance,
            COUNT(*) AS transaction_count
        FROM transactions
        WHERE user_id = %s
        """,
        ("income", "expense", "income", user_id),
    ) or {}

    total_income = _to_float(kpi_row.get("total_income"))
    total_expenses = _to_float(kpi_row.get("total_expenses"))
    net_balance = round(total_income - total_expenses, 2)

    return {
        "total_income": total_income,
        "total_expenses": total_expenses,
        "net_balance": net_balance,
        "transaction_count": int(kpi_row.get("transaction_count") or 0),
        "category_breakdown": _query_category_breakdown(user_id, "expense"),
        "income_breakdown": _query_category_breakdown(user_id, "income"),
    }


def _validate_transaction_payload(body: dict, user_id: int):
    """Validate incoming POST/PUT transaction fields and category ownership."""
    description = (body.get("description") or "").strip()
    if not description:
        return None, ("Description is required.", 400)
    if len(description) > 200:
        return None, ("Description must be 200 characters or fewer.", 400)

    raw_amount = body.get("amount")
    if raw_amount is None or isinstance(raw_amount, bool) or str(raw_amount).strip() == "":
        return None, ("Amount is required and must be greater than 0.", 400)
    try:
        parsed_amount = float(raw_amount)
    except (TypeError, ValueError):
        return None, ("Amount must be a valid number.", 400)
    if not math.isfinite(parsed_amount):
        return None, ("Amount must be a finite number.", 400)
    amount = round(parsed_amount, 2)
    if amount <= 0:
        return None, ("Amount must be greater than 0.", 400)
    if amount > MAX_AMOUNT:
        return None, ("Amount exceeds the maximum allowed limit.", 400)

    tx_type = (body.get("type") or "").strip().lower()
    if tx_type not in VALID_TYPES:
        return None, ("Transaction type must be 'income' or 'expense'.", 400)

    raw_cat_id = body.get("category_id")
    if raw_cat_id is None or isinstance(raw_cat_id, bool) or str(raw_cat_id).strip() == "":
        return None, ("Category is required.", 400)
    try:
        category_id = int(raw_cat_id)
    except (TypeError, ValueError):
        return None, ("Category ID must be a valid integer.", 400)
    if category_id <= 0:
        return None, ("Category ID must be positive.", 400)

    cat = query_one(
        """
        SELECT category_id, user_id, name, type, is_default
        FROM categories
        WHERE category_id = %s
        """,
        (category_id,),
    )
    if not cat or (not bool(cat["is_default"]) and cat["user_id"] != user_id):
        return None, ("Selected category is invalid or unavailable.", 400)

    raw_date = (body.get("transaction_date") or "").strip()
    if not raw_date:
        return None, ("Transaction date is required.", 400)
    try:
        parsed_date = datetime.strptime(raw_date, "%Y-%m-%d").date()
    except ValueError:
        return None, ("Transaction date must use YYYY-MM-DD format.", 400)

    return {
        "description": description,
        "amount": amount,
        "type": tx_type,
        "category_id": category_id,
        "transaction_date": parsed_date.isoformat(),
    }, None


def _get_owned_transaction(transaction_id: int, user_id: int):
    """Fetch transaction by ID and verify ownership; returns (row, error_response)."""
    row = query_one(
        f"{_TX_SELECT_JOIN} WHERE t.transaction_id = %s",
        (transaction_id,),
    )
    if not row:
        return None, (jsonify({"error": "Transaction not found."}), 404)
    if int(row["user_id"]) != user_id:
        return None, (jsonify({"error": "You do not have permission to access this transaction."}), 403)
    return row, None


# ============================================================================
# CATEGORIES CRUD (/api/categories/*)
# ============================================================================

@transactions_bp.route("/api/categories", methods=["GET"])
@login_required
def list_categories():
    """Return all default categories plus the logged-in user's custom categories."""
    user_id = get_current_user_id()
    rows = query_all(
        """
        SELECT category_id, user_id, name, type, is_default
        FROM categories
        WHERE is_default = %s OR user_id = %s
        ORDER BY is_default DESC, name ASC
        """,
        (True, user_id),
    )
    return jsonify({"categories": [_serialize_category(r) for r in rows]}), 200


@transactions_bp.route("/api/categories", methods=["POST"])
@login_required
def create_category():
    """Create a custom category owned by the logged-in user (is_default = FALSE)."""
    user_id = get_current_user_id()
    body = request.get_json(silent=True) or {}

    name = (body.get("name") or "").strip()
    cat_type = (body.get("type") or "").strip().lower()

    if not name:
        return jsonify({"error": "Category name is required."}), 400
    if len(name) > 60:
        return jsonify({"error": "Category name must be 60 characters or fewer."}), 400
    if cat_type not in VALID_TYPES:
        return jsonify({"error": "Category type must be 'income' or 'expense'."}), 400

    duplicate = query_one(
        """
        SELECT category_id
        FROM categories
        WHERE (is_default = %s OR user_id = %s)
          AND LOWER(name) = LOWER(%s)
          AND type = %s
        """,
        (True, user_id, name, cat_type),
    )
    if duplicate:
        return jsonify({"error": f"A {cat_type} category named '{name}' already exists."}), 409

    new_id = execute(
        """
        INSERT INTO categories (user_id, name, type, is_default)
        VALUES (%s, %s, %s, %s)
        """,
        (user_id, name, cat_type, False),
        returning_col="category_id",
    )

    created = query_one(
        "SELECT category_id, user_id, name, type, is_default FROM categories WHERE category_id = %s",
        (new_id,),
    )
    return jsonify({
        "message": "Category created successfully.",
        "category_id": int(new_id),
        "category": _serialize_category(created),
    }), 201


@transactions_bp.route("/api/categories/<int:category_id>", methods=["DELETE"])
@login_required
def delete_category(category_id: int):
    """Delete a custom category owned by the logged-in user (blocks defaults & in-use categories)."""
    user_id = get_current_user_id()
    cat = query_one(
        "SELECT category_id, user_id, name, type, is_default FROM categories WHERE category_id = %s",
        (category_id,),
    )
    if not cat:
        return jsonify({"error": "Category not found."}), 404
    if bool(cat["is_default"]):
        return jsonify({"error": "Default system categories cannot be deleted."}), 403
    if cat["user_id"] is None or int(cat["user_id"]) != user_id:
        return jsonify({"error": "You can only delete your own custom categories."}), 403

    in_use = query_one(
        "SELECT COUNT(*) AS cnt FROM transactions WHERE category_id = %s",
        (category_id,),
    )
    if in_use and int(in_use["cnt"] or 0) > 0:
        count = int(in_use["cnt"])
        return jsonify({
            "error": f"Cannot delete '{cat['name']}' because {count} transaction(s) reference it."
        }), 409

    execute(
        "DELETE FROM categories WHERE category_id = %s AND user_id = %s",
        (category_id, user_id),
    )
    return jsonify({
        "message": "Category deleted successfully.",
        "category_id": category_id,
    }), 200


# ============================================================================
# TRANSACTIONS CRUD & CALCULATION FORM #1 (/api/transactions/*)
# ============================================================================

@transactions_bp.route("/api/transactions", methods=["GET"])
@login_required
def list_transactions():
    """Return logged-in user's transactions joined with category names + Calc Form #1 summary."""
    user_id = get_current_user_id()
    rows = query_all(
        f"{_TX_SELECT_JOIN} WHERE t.user_id = %s ORDER BY t.transaction_date DESC, t.transaction_id DESC",
        (user_id,),
    )
    summary = _build_calc_form_1_summary(user_id)
    return jsonify({
        "transactions": [_serialize_transaction(r) for r in rows],
        "summary": summary,
    }), 200


@transactions_bp.route("/api/transactions/summary", methods=["GET"])
@login_required
def transactions_summary():
    """Return Calculation Form #1 totals and category breakdown directly from SQL."""
    user_id = get_current_user_id()
    summary = _build_calc_form_1_summary(user_id)
    return jsonify({"summary": summary, **summary}), 200


@transactions_bp.route("/api/transactions", methods=["POST"])
@login_required
def create_transaction():
    """Validate and insert a new transaction for the logged-in user."""
    user_id = get_current_user_id()
    body = request.get_json(silent=True) or {}

    cleaned, error = _validate_transaction_payload(body, user_id)
    if error:
        message, status_code = error
        return jsonify({"error": message}), status_code

    new_id = execute(
        """
        INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, description)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (
            user_id,
            cleaned["category_id"],
            cleaned["type"],
            cleaned["amount"],
            cleaned["transaction_date"],
            cleaned["description"],
        ),
        returning_col="transaction_id",
    )

    created = query_one(
        f"{_TX_SELECT_JOIN} WHERE t.transaction_id = %s AND t.user_id = %s",
        (new_id, user_id),
    )
    summary = _build_calc_form_1_summary(user_id)
    return jsonify({
        "message": "Transaction added successfully.",
        "transaction_id": int(new_id),
        "transaction": _serialize_transaction(created),
        "summary": summary,
    }), 201


@transactions_bp.route("/api/transactions/<int:transaction_id>", methods=["PUT"])
@login_required
def update_transaction(transaction_id: int):
    """Update an existing transaction owned by the logged-in user and refresh updated_at."""
    user_id = get_current_user_id()
    _, err_response = _get_owned_transaction(transaction_id, user_id)
    if err_response:
        return err_response

    body = request.get_json(silent=True) or {}
    cleaned, error = _validate_transaction_payload(body, user_id)
    if error:
        message, status_code = error
        return jsonify({"error": message}), status_code

    execute(
        """
        UPDATE transactions
        SET category_id = %s,
            type = %s,
            amount = %s,
            transaction_date = %s,
            description = %s,
            updated_at = CURRENT_TIMESTAMP
        WHERE transaction_id = %s AND user_id = %s
        """,
        (
            cleaned["category_id"],
            cleaned["type"],
            cleaned["amount"],
            cleaned["transaction_date"],
            cleaned["description"],
            transaction_id,
            user_id,
        ),
    )

    updated = query_one(
        f"{_TX_SELECT_JOIN} WHERE t.transaction_id = %s AND t.user_id = %s",
        (transaction_id, user_id),
    )
    summary = _build_calc_form_1_summary(user_id)
    return jsonify({
        "message": "Transaction updated successfully.",
        "transaction": _serialize_transaction(updated),
        "summary": summary,
    }), 200


@transactions_bp.route("/api/transactions/<int:transaction_id>", methods=["DELETE"])
@login_required
def delete_transaction(transaction_id: int):
    """Delete a transaction owned by the logged-in user."""
    user_id = get_current_user_id()
    _, err_response = _get_owned_transaction(transaction_id, user_id)
    if err_response:
        return err_response

    execute(
        "DELETE FROM transactions WHERE transaction_id = %s AND user_id = %s",
        (transaction_id, user_id),
    )
    summary = _build_calc_form_1_summary(user_id)
    return jsonify({
        "message": "Transaction deleted successfully.",
        "transaction_id": transaction_id,
        "summary": summary,
    }), 200
