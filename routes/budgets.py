"""
routes/budgets.py — Starter Module (Owner: Omar Mohamad-Ali Jameel Al-Jmal)
Project: CIS382_Fall2026_Group20_Project

Pre-wired by Zakaria in Phase 1 Handoff so Omar can start implementing
Monthly Budgets CRUD, Search/Filter, Reports, and Calculation Form #2 immediately.

Assigned API Prefixes:
    - /api/budgets/*    (GET, POST, PUT/<id>, DELETE/<id>)
    - /api/reports/*    (GET /monthly, GET /search)

How to use Zakaria's helpers:
    user_id = get_current_user_id()
    rows = query_all("SELECT * FROM budgets WHERE user_id = %s", (user_id,))
"""

from flask import Blueprint, jsonify
from routes.auth import get_current_user_id, login_required

budgets_bp = Blueprint("budgets", __name__)


@budgets_bp.route("/api/budgets", methods=["GET"])
@login_required
def list_budgets():
    """
    TODO (Omar — Phase 2):
      - Return monthly budgets for get_current_user_id() with Calculation Form #2:
        Spent, Remaining = Limit - Spent, Usage %, and Over-Budget / >=80% alert flag.
      - Implement POST /api/budgets and DELETE /api/budgets/<id>.
    """
    user_id = get_current_user_id()
    return jsonify({
        "status": "starter_ready",
        "owner": "Omar",
        "user_id": user_id,
        "budgets": [],
        "alerts": [],
    }), 200


@budgets_bp.route("/api/reports/monthly", methods=["GET"])
@login_required
def monthly_report():
    """
    TODO (Omar — Phase 2):
      - Implement search/filter by date range, category, type, and min/max amount.
      - Compute filtered transaction count, total income, total expenses, and net cash flow.
    """
    user_id = get_current_user_id()
    return jsonify({
        "status": "starter_ready",
        "owner": "Omar",
        "user_id": user_id,
        "totals": {
            "count": 0,
            "total_income": 0.0,
            "total_expenses": 0.0,
            "net_cash_flow": 0.0,
        },
        "breakdown": [],
    }), 200
