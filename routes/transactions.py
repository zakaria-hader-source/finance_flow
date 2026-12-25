"""
routes/transactions.py — Starter Module (Owner: Mohamad Saif-Aldeen Mohamad Issa)
Project: CIS382_Fall2026_Group20_Project

Pre-wired by Zakaria in Phase 1 Handoff so Mohamad can start implementing
Transactions CRUD, Categories CRUD, and Calculation Form #1 immediately.

Assigned API Prefixes:
    - /api/transactions/*   (GET, POST, PUT/<id>, DELETE/<id>, GET /summary)
    - /api/categories/*     (GET, POST, DELETE/<id>)

How to use Zakaria's helpers:
    user_id = get_current_user_id()
    rows = query_all("SELECT * FROM transactions WHERE user_id = %s", (user_id,))
"""

from flask import Blueprint, jsonify
from db import query_all
from routes.auth import get_current_user_id, login_required

transactions_bp = Blueprint("transactions", __name__)


@transactions_bp.route("/api/categories", methods=["GET"])
@login_required
def list_categories():
    """Starter endpoint: returns default + user's custom categories from SQL."""
    user_id = get_current_user_id()
    categories = query_all(
        """
        SELECT category_id, user_id, name, type, is_default
        FROM categories
        WHERE is_default = %s OR user_id = %s
        ORDER BY is_default DESC, name ASC
        """,
        (True, user_id),
    )
    return jsonify({"categories": categories}), 200


@transactions_bp.route("/api/transactions", methods=["GET"])
@login_required
def list_transactions():
    """
    TODO (Mohamad — Phase 2):
      - Return the logged-in user's transactions joined with categories.
      - Implement POST /api/transactions, PUT /api/transactions/<id>, DELETE /api/transactions/<id>.
      - Implement Calculation Form #1 (Total Income, Total Expenses, Net Balance, Category Breakdown).
    """
    user_id = get_current_user_id()
    return jsonify({
        "status": "starter_ready",
        "owner": "Mohamad",
        "user_id": user_id,
        "transactions": [],
        "summary": {
            "total_income": 0.0,
            "total_expenses": 0.0,
            "net_balance": 0.0,
            "category_breakdown": [],
        },
    }), 200
