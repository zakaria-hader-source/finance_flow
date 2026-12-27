"""Finance Flow - Monthly Budgets & Filtered Reports (Calculation Form #2).

Owner: Omar Al-Jmal (2023902032) - branch omar-budgets
"""
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from flask import Blueprint, jsonify, request

from db import execute, query_all, query_one
from routes.auth import get_current_user_id, login_required

budgets_bp = Blueprint("budgets", __name__)

WARNING_PCT = Decimal("80")
MAX_AMOUNT = Decimal("9999999999.99")  # NUMERIC(12,2)


# ---------- validation helpers ----------
def error(message, code=400):
    return jsonify({"error": message}), code


def to_int(value, name, low, high):
    try:
        number = int(str(value).strip())
    except ValueError:
        raise ValueError(f"{name} must be a whole number")
    if not low <= number <= high:
        raise ValueError(f"{name} must be between {low} and {high}")
    return number


def to_money(value, name):
    try:
        number = Decimal(str(value).strip())
    except InvalidOperation:
        raise ValueError(f"{name} must be a number")
    if not number.is_finite() or number < 0 or number > MAX_AMOUNT:
        raise ValueError(f"{name} is out of range")
    return number.quantize(Decimal("0.01"))


def to_date(value, name):
    try:
        return datetime.strptime(value, "%Y-%m-%d").date().isoformat()
    except ValueError:
        raise ValueError(f"{name} must be a valid date (YYYY-MM-DD)")


def money(value):
    """SQL may return None, float or Decimal: normalise to Decimal."""
    return Decimal(str(value or 0)).quantize(Decimal("0.01"))


def month_range(month, year):
    """[first day of month, first day of next month)"""
    start = date(year, month, 1)
    end = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    return start.isoformat(), end.isoformat()


# ---------- Calculation Form #2 ----------
def calculate(limit, spent):
    remaining = limit - spent
    usage = spent / limit * 100 if limit > 0 else Decimal("0")
    if usage > 100:
        status = "over"
    elif usage >= WARNING_PCT:
        status = "warning"
    else:
        status = "ok"
    return remaining, usage, status


def create_alert(uid, budget_id, category, status, month, year):
    """Store each threshold alert once per budget."""
    label = "Over Budget (>100%)" if status == "over" else "Warning (>=80%)"
    message = f"{category}: {label} for {month:02d}/{year}"[:255]
    found = query_one(
        "SELECT alert_id FROM alerts WHERE user_id = %s AND budget_id = %s AND message = %s",
        (uid, budget_id, message))
    if not found:
        execute(
            "INSERT INTO alerts (user_id, budget_id, message, is_read) VALUES (%s, %s, %s, FALSE)",
            (uid, budget_id, message))
    return message


# ---------- budgets API ----------
@budgets_bp.route("/api/budgets", methods=["GET"])
@login_required
def list_budgets():
    uid = get_current_user_id()
    today = date.today()
    try:
        month = to_int(request.args.get("month") or today.month, "month", 1, 12)
        year = to_int(request.args.get("year") or today.year, "year", 2020, 2100)
    except ValueError as exc:
        return error(str(exc))

    start, end = month_range(month, year)
    rows = query_all(
        "SELECT b.budget_id, b.category_id, c.name AS category_name, b.limit_amount, "
        "       COALESCE(SUM(t.amount), 0) AS spent "
        "FROM budgets b "
        "JOIN categories c ON c.category_id = b.category_id "
        "LEFT JOIN transactions t ON t.user_id = b.user_id "
        "      AND t.category_id = b.category_id AND t.type = 'expense' "
        "      AND t.transaction_date >= %s AND t.transaction_date < %s "
        "WHERE b.user_id = %s AND b.month = %s AND b.year = %s "
        "GROUP BY b.budget_id, b.category_id, c.name, b.limit_amount "
        "ORDER BY c.name",
        (start, end, uid, month, year))

    budgets, active = [], set()
    for row in rows:
        limit, spent = money(row["limit_amount"]), money(row["spent"])
        remaining, usage, status = calculate(limit, spent)
        if status != "ok":
            active.add(create_alert(uid, row["budget_id"], row["category_name"], status, month, year))
        budgets.append({
            "budget_id": row["budget_id"],
            "category_id": row["category_id"],
            "category_name": row["category_name"],
            "limit_amount": float(limit),
            "spent": float(spent),
            "remaining": float(remaining),
            "usage_pct": float(round(usage, 1)),
            "status": status,
        })
    alerts = query_all(
        "SELECT a.alert_id, a.message FROM alerts a JOIN budgets b ON b.budget_id = a.budget_id "
        "WHERE a.user_id = %s AND b.month = %s AND b.year = %s AND a.is_read = FALSE "
        "ORDER BY a.alert_id DESC", (uid, month, year))
    return jsonify({"month": month, "year": year, "budgets": budgets,
                    # hide alerts that no longer apply (limit raised, expense removed)
                    "alerts": [a for a in alerts if a["message"] in active]}), 200


@budgets_bp.route("/api/budgets", methods=["POST"])
@login_required
def save_budget():
    uid = get_current_user_id()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("JSON body is required")
    try:
        category_id = to_int(data.get("category_id"), "category_id", 1, 2147483647)
        month = to_int(data.get("month"), "month", 1, 12)
        year = to_int(data.get("year"), "year", 2020, 2100)
        limit = to_money(data.get("limit_amount"), "limit_amount")
    except ValueError as exc:
        return error(str(exc))
    if limit <= 0:
        return error("limit_amount must be greater than 0")

    category = query_one(
        "SELECT category_id FROM categories WHERE category_id = %s "
        "AND type = 'expense' AND (user_id IS NULL OR user_id = %s)",
        (category_id, uid))
    if not category:
        return error("Choose a valid expense category")

    key = (uid, category_id, month, year)
    find = ("SELECT budget_id FROM budgets WHERE user_id = %s AND category_id = %s "
            "AND month = %s AND year = %s")
    existing = query_one(find, key)
    if existing:
        execute("UPDATE budgets SET limit_amount = %s WHERE budget_id = %s AND user_id = %s",
                (str(limit), existing["budget_id"], uid))
        return jsonify({"message": "Budget updated", "budget_id": existing["budget_id"]}), 200

    new_id = execute(
        "INSERT INTO budgets (user_id, category_id, month, year, limit_amount) "
        "VALUES (%s, %s, %s, %s, %s)", key + (str(limit),), returning_col="budget_id")
    return jsonify({"message": "Budget created", "budget_id": new_id}), 201


@budgets_bp.route("/api/budgets/<int:budget_id>", methods=["PUT"])
@login_required
def update_budget(budget_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("JSON body is required")
    try:
        limit = to_money(data.get("limit_amount"), "limit_amount")
    except ValueError as exc:
        return error(str(exc))
    if limit <= 0:
        return error("limit_amount must be greater than 0")
    execute("UPDATE budgets SET limit_amount = %s WHERE budget_id = %s AND user_id = %s",
                      (str(limit), budget_id, get_current_user_id()))
    # execute() returns a row count on SQLite only, so confirm ownership with a query
    if not query_one("SELECT budget_id FROM budgets WHERE budget_id = %s AND user_id = %s",
                     (budget_id, get_current_user_id())):
        return error("Budget not found", 404)
    return jsonify({"message": "Budget updated", "budget_id": budget_id}), 200


@budgets_bp.route("/api/budgets/<int:budget_id>", methods=["DELETE"])
@login_required
def delete_budget(budget_id):
    uid = get_current_user_id()
    owned = query_one("SELECT budget_id FROM budgets WHERE budget_id = %s AND user_id = %s",
                      (budget_id, uid))
    if not owned:
        return error("Budget not found", 404)
    execute("DELETE FROM alerts WHERE budget_id = %s AND user_id = %s", (budget_id, uid))
    execute("DELETE FROM budgets WHERE budget_id = %s AND user_id = %s", (budget_id, uid))
    return jsonify({"message": "Budget deleted"}), 200


@budgets_bp.route("/api/budgets/alerts/<int:alert_id>/read", methods=["PATCH"])
@login_required
def mark_alert_read(alert_id):
    uid = get_current_user_id()
    if not query_one("SELECT alert_id FROM alerts WHERE alert_id = %s AND user_id = %s",
                     (alert_id, uid)):
        return error("Alert not found", 404)
    execute("UPDATE alerts SET is_read = TRUE WHERE alert_id = %s AND user_id = %s",
            (alert_id, uid))
    return jsonify({"message": "Alert marked as read"}), 200


# ---------- reports API ----------
@budgets_bp.route("/api/reports/monthly", methods=["GET"])
@budgets_bp.route("/api/reports/search", methods=["GET"])
@login_required
def monthly_report():
    args = request.args
    # Only fixed SQL fragments are added here; user values go in params.
    where, params, values = ["t.user_id = %s"], [get_current_user_id()], {}
    try:
        if args.get("from"):
            values["from"] = to_date(args["from"], "from")
            where.append("t.transaction_date >= %s")
            params.append(values["from"])
        if args.get("to"):
            values["to"] = to_date(args["to"], "to")
            where.append("t.transaction_date <= %s")
            params.append(values["to"])
        if args.get("category_id"):
            where.append("t.category_id = %s")
            params.append(to_int(args["category_id"], "category_id", 1, 2147483647))
        if args.get("type"):
            if args["type"] not in ("income", "expense"):
                raise ValueError("type must be income or expense")
            where.append("t.type = %s")
            params.append(args["type"])
        if args.get("min_amount"):
            values["min"] = to_money(args["min_amount"], "min_amount")
            where.append("t.amount >= %s")
            params.append(float(values["min"]))
        if args.get("max_amount"):
            values["max"] = to_money(args["max_amount"], "max_amount")
            where.append("t.amount <= %s")
            params.append(float(values["max"]))
    except ValueError as exc:
        return error(str(exc))
    if "from" in values and "to" in values and values["from"] > values["to"]:
        return error("'from' date must not be after 'to' date")
    if "min" in values and "max" in values and values["min"] > values["max"]:
        return error("min_amount must not exceed max_amount")

    rows = query_all(
        "SELECT t.transaction_id, t.transaction_date, t.description, t.type, t.amount, "
        "       t.category_id, c.name AS category_name "
        "FROM transactions t LEFT JOIN categories c ON c.category_id = t.category_id "
        "WHERE " + " AND ".join(where) +
        " ORDER BY t.transaction_date DESC, t.transaction_id DESC",
        tuple(params))

    totals = {"income": Decimal("0"), "expense": Decimal("0")}
    breakdown, transactions = {}, []
    for row in rows:
        amount = money(row["amount"])
        name = row["category_name"] or "Uncategorized"
        totals[row["type"]] += amount
        item = breakdown.setdefault((name, row["type"]), {"count": 0, "total": Decimal("0")})
        item["count"] += 1
        item["total"] += amount
        transactions.append({
            "transaction_id": row["transaction_id"],
            "date": str(row["transaction_date"])[:10],
            "description": row["description"] or "",
            "type": row["type"],
            "category_name": name,
            "amount": float(amount),
        })

    return jsonify({
        "transactions": transactions,
        "category_breakdown": [
            {"category_name": name, "type": kind, "count": v["count"], "total": float(v["total"])}
            for (name, kind), v in sorted(breakdown.items(), key=lambda i: -i[1]["total"])
        ],
        "totals": {
            "count": len(transactions),
            "total_income": float(totals["income"]),
            "total_expenses": float(totals["expense"]),
            "net_cash_flow": float(totals["income"] - totals["expense"]),
        },
    }), 200
