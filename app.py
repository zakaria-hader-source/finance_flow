"""
app.py — Core Flask Application & Blueprint Wiring (Owner: Zakaria Khaled Mohammad Hader)
Project: CIS382_Fall2026_Group20_Project
Application: Finance Flow (Milestone 3)

Registers:
    - routes.auth.auth_bp                 (/api/auth/*)                — Zakaria (LIVE)
    - routes.transactions.transactions_bp (/api/transactions/*, /api/categories/*) — Mohamad
    - routes.budgets.budgets_bp           (/api/budgets/*, /api/reports/*)         — Omar
"""

import os
from datetime import timedelta
from pathlib import Path
from dotenv import load_dotenv
from flask import Flask, jsonify, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix

from db import init_db, is_postgres
from routes.auth import auth_bp
from routes.transactions import transactions_bp
from routes.budgets import budgets_bp
from routes.admin import admin_bp

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def create_app() -> Flask:
    app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")
    # Trust X-Forwarded-Proto/For headers behind AWS App Runner / Elastic Beanstalk HTTPS proxy
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    # Session & security settings (override SECRET_KEY in cloud environment variables)
    app.secret_key = os.environ.get("SECRET_KEY", "cis382-group20-dev-secret-change-in-cloud")
    app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=7)
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    app.config["SESSION_COOKIE_SECURE"] = os.environ.get("FLASK_ENV") == "production"

    # Initialize SQL database tables & default categories on startup
    init_db()

    # Register all team blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(transactions_bp)
    app.register_blueprint(budgets_bp)
    app.register_blueprint(admin_bp)

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({
            "status": "ok",
            "project": "CIS382_Fall2026_Group20_Project",
            "application": "Finance Flow",
            "milestone": "Milestone 4 - Final Release",
            "database": "postgresql" if is_postgres() else "sqlite",
        }), 200

    @app.route("/")
    def index():
        return send_from_directory(BASE_DIR, "index.html")

    return app


app = create_app()
application = app  # AWS Elastic Beanstalk WSGI alias

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_ENV") != "production"
    app.run(host="0.0.0.0", port=port, debug=debug)
