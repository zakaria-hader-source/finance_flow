"""
routes/auth.py — Live Auth & Session Helper (Owner: Zakaria Khaled Mohammad Hader)
Project: CIS382_Fall2026_Group20_Project

Provides:
    - POST /api/auth/register  (creates user with hashed password + logs in)
    - POST /api/auth/login     (verifies email/password + sets server session)
    - POST /api/auth/logout    (clears server session)
    - GET  /api/auth/me        (returns currently logged-in user)

Shared helpers for Mohamad (routes/transactions.py) and Omar (routes/budgets.py):
    - get_current_user_id() -> int | None
    - @login_required       -> decorator returning HTTP 401 if not logged in
"""

from functools import wraps
from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash
from db import execute, query_one

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def get_current_user_id() -> int | None:
    """Return the logged-in user's ID from the Flask session, or None."""
    uid = session.get("user_id")
    return int(uid) if uid is not None else None


def login_required(view_func):
    """Protect an API endpoint so only authenticated users can access it."""
    @wraps(view_func)
    def wrapped(*args, **kwargs):
        if get_current_user_id() is None:
            return jsonify({"error": "Authentication required. Please sign in."}), 401
        return view_func(*args, **kwargs)
    return wrapped


def _public_user(row: dict) -> dict:
    """Strip password_hash before returning user info to the frontend."""
    return {
        "user_id": row["user_id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "phone": row.get("phone") or "",
        "role": row.get("role") or "user",
        "created_at": str(row.get("created_at") or ""),
    }


@auth_bp.route("/register", methods=["POST"])
def register():
    body = request.get_json(silent=True) or {}
    full_name = (body.get("full_name") or "").strip()
    email = (body.get("email") or "").strip().lower()
    password = body.get("password") or ""
    phone = (body.get("phone") or "").strip()

    if not full_name:
        return jsonify({"error": "Full name is required."}), 400
    if not email or "@" not in email or "." not in email.split("@")[-1]:
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters long."}), 400

    existing = query_one("SELECT user_id FROM users WHERE LOWER(email) = %s", (email,))
    if existing:
        return jsonify({"error": "An account with this email already exists."}), 409

    password_hash = generate_password_hash(password, method="pbkdf2:sha256")
    user_id = execute(
        """
        INSERT INTO users (full_name, email, password_hash, phone, role)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (full_name, email, password_hash, phone, "user"),
        returning_col="user_id",
    )

    session.clear()
    session["user_id"] = int(user_id)
    session.permanent = True

    user = query_one(
        "SELECT user_id, full_name, email, phone, role, created_at FROM users WHERE user_id = %s",
        (user_id,),
    )
    return jsonify({"message": "Account created successfully.", "user": _public_user(user)}), 201


@auth_bp.route("/login", methods=["POST"])
def login():
    body = request.get_json(silent=True) or {}
    email = (body.get("email") or "").strip().lower()
    password = body.get("password") or ""

    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    user = query_one(
        "SELECT user_id, full_name, email, password_hash, phone, role, created_at FROM users WHERE LOWER(email) = %s",
        (email,),
    )
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid email or password."}), 401

    session.clear()
    session["user_id"] = int(user["user_id"])
    session.permanent = True

    return jsonify({"message": "Signed in successfully.", "user": _public_user(user)}), 200


@auth_bp.route("/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Signed out successfully."}), 200


@auth_bp.route("/me", methods=["GET"])
def me():
    user_id = get_current_user_id()
    if user_id is None:
        return jsonify({"authenticated": False, "user": None}), 401

    user = query_one(
        "SELECT user_id, full_name, email, phone, role, created_at FROM users WHERE user_id = %s",
        (user_id,),
    )
    if not user:
        session.clear()
        return jsonify({"authenticated": False, "user": None}), 401

    return jsonify({"authenticated": True, "user": _public_user(user)}), 200


@auth_bp.route("/profile", methods=["PUT"])
@login_required
def update_profile():
    """Update the logged-in user's full name, email, and phone (FR-12)."""
    user_id = get_current_user_id()
    body = request.get_json(silent=True) or {}
    full_name = (body.get("full_name") or "").strip()
    email = (body.get("email") or "").strip().lower()
    phone = (body.get("phone") or "").strip()

    if not full_name or len(full_name) > 100:
        return jsonify({"error": "Full name is required (max 100 characters)."}), 400
    if not email or "@" not in email or "." not in email.split("@")[-1]:
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(phone) > 30:
        return jsonify({"error": "Phone number must be 30 characters or fewer."}), 400

    duplicate = query_one(
        "SELECT user_id FROM users WHERE LOWER(email) = %s AND user_id != %s",
        (email, user_id),
    )
    if duplicate:
        return jsonify({"error": "That email address is already in use by another account."}), 409

    execute(
        "UPDATE users SET full_name = %s, email = %s, phone = %s WHERE user_id = %s",
        (full_name, email, phone, user_id),
    )
    updated = query_one(
        "SELECT user_id, full_name, email, phone, role, created_at FROM users WHERE user_id = %s",
        (user_id,),
    )
    return jsonify({"message": "Profile updated successfully.", "user": _public_user(updated)}), 200


@auth_bp.route("/password", methods=["PUT"])
@login_required
def change_password():
    """Verify current password and store a new hashed password (FR-12, NFR-02)."""
    user_id = get_current_user_id()
    body = request.get_json(silent=True) or {}
    current_password = body.get("current_password") or ""
    new_password = body.get("new_password") or ""

    if not current_password or not new_password:
        return jsonify({"error": "Current password and new password are required."}), 400
    if len(new_password) < 6:
        return jsonify({"error": "New password must be at least 6 characters long."}), 400

    user = query_one("SELECT password_hash FROM users WHERE user_id = %s", (user_id,))
    if not user or not check_password_hash(user["password_hash"], current_password):
        return jsonify({"error": "Current password is incorrect."}), 401

    new_hash = generate_password_hash(new_password, method="pbkdf2:sha256")
    execute("UPDATE users SET password_hash = %s WHERE user_id = %s", (new_hash, user_id))
    return jsonify({"message": "Password updated successfully."}), 200
