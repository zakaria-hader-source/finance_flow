"""
db.py — Finance Flow Database Layer (Owner: Zakaria Khaled Mohammad Hader)
Project: CIS382_Fall2026_Group20_Project

Connects to SQL using the DATABASE_URL environment variable so the exact same
code works both locally (SQLite default or local PostgreSQL) and in the cloud
(Azure Database for PostgreSQL).

Helpers exported for the whole team (Zakaria, Mohamad, Omar):
    - query_all(sql, params=())   -> list[dict]
    - query_one(sql, params=())   -> dict | None
    - execute(sql, params=())     -> int | None (inserted row ID if INSERT)
    - init_db()                   -> initializes tables from schema.sql + seeds default categories

Note for Mohamad & Omar:
    Write your SQL placeholders using %s (standard PostgreSQL style).
    When running locally with SQLite, db.py automatically converts %s to ?.
"""

import os
import re
import sqlite3
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

DEFAULT_SQLITE_PATH = BASE_DIR / "financeflow.db"
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DEFAULT_SQLITE_PATH}")

DEFAULT_CATEGORIES = [
    ("Food", "expense"),
    ("Transport", "expense"),
    ("Housing", "expense"),
    ("Bills", "expense"),
    ("Shopping", "expense"),
    ("Health", "expense"),
    ("Entertainment", "expense"),
    ("Salary", "income"),
    ("Freelance", "income"),
    ("Other", "expense"),
]


def is_postgres() -> bool:
    url = os.environ.get("DATABASE_URL", DATABASE_URL)
    return url.startswith("postgres://") or url.startswith("postgresql://")


def _get_sqlite_path() -> str:
    url = os.environ.get("DATABASE_URL", DATABASE_URL)
    if url.startswith("sqlite:///"):
        return url[len("sqlite:///"):]
    return str(DEFAULT_SQLITE_PATH)


def get_connection():
    """Open a database connection based on DATABASE_URL."""
    if is_postgres():
        import psycopg2
        from psycopg2.extras import RealDictCursor

        url = os.environ.get("DATABASE_URL", DATABASE_URL)
        # Render / Azure sometimes provide postgres:// instead of postgresql://
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql://", 1)
        return psycopg2.connect(url, cursor_factory=RealDictCursor)

    conn = sqlite3.connect(_get_sqlite_path())
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def _adapt_sql(sql: str) -> str:
    """Adapt PostgreSQL-style %s placeholders to SQLite ? placeholders when on SQLite."""
    if is_postgres():
        return sql
    return sql.replace("%s", "?")


def query_all(sql: str, params=()) -> list[dict]:
    """Run a SELECT query and return all rows as a list of dictionaries."""
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(_adapt_sql(sql), tuple(params))
        rows = cur.fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def query_one(sql: str, params=()):
    """Run a SELECT query and return a single dictionary row (or None)."""
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(_adapt_sql(sql), tuple(params))
        row = cur.fetchone()
        return dict(row) if row is not None else None
    finally:
        conn.close()


def execute(sql: str, params=(), returning_col: str | None = None):
    """
    Run an INSERT, UPDATE, or DELETE statement and commit.
    For INSERTs, pass returning_col (e.g. 'user_id') so the new primary key
    is returned identically on both SQLite and PostgreSQL.
    """
    conn = get_connection()
    try:
        cur = conn.cursor()
        stmt = sql.strip().rstrip(";")

        if is_postgres():
            if returning_col and "RETURNING" not in stmt.upper():
                stmt = f"{stmt} RETURNING {returning_col}"
            cur.execute(stmt, tuple(params))
            result = None
            if returning_col:
                row = cur.fetchone()
                result = row[returning_col] if row else None
            conn.commit()
            return result
        else:
            cur.execute(_adapt_sql(stmt), tuple(params))
            conn.commit()
            return cur.lastrowid if returning_col else cur.rowcount
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _schema_for_sqlite(schema_sql: str) -> str:
    """Convert PostgreSQL SERIAL syntax in schema.sql for local SQLite."""
    return re.sub(r"\bSERIAL\s+PRIMARY\s+KEY\b", "INTEGER PRIMARY KEY AUTOINCREMENT", schema_sql, flags=re.IGNORECASE)


def init_db() -> None:
    """Initialize all tables from schema.sql and seed default system categories."""
    schema_path = BASE_DIR / "schema.sql"
    schema_sql = schema_path.read_text(encoding="utf-8")

    conn = get_connection()
    try:
        if is_postgres():
            cur = conn.cursor()
            cur.execute(schema_sql)
            conn.commit()
        else:
            conn.executescript(_schema_for_sqlite(schema_sql))
            conn.commit()
    finally:
        conn.close()

    # Seed default categories once (idempotent)
    existing = query_all("SELECT name FROM categories WHERE is_default = %s", (True,))
    existing_names = {row["name"].lower() for row in existing}
    for name, cat_type in DEFAULT_CATEGORIES:
        if name.lower() not in existing_names:
            execute(
                "INSERT INTO categories (user_id, name, type, is_default) VALUES (%s, %s, %s, %s)",
                (None, name, cat_type, True),
            )

    # Seed one default Admin account if no admin exists yet (FR-02, FR-14)
    has_admin = query_one("SELECT user_id FROM users WHERE role = %s", ("admin",))
    if not has_admin:
        from werkzeug.security import generate_password_hash
        admin_email = os.environ.get("DEFAULT_ADMIN_EMAIL", "admin@financeflow.app").strip().lower()
        admin_pwd = os.environ.get("DEFAULT_ADMIN_PASSWORD", "admin1234")
        exists_email = query_one("SELECT user_id FROM users WHERE LOWER(email) = %s", (admin_email,))
        if not exists_email:
            execute(
                "INSERT INTO users (full_name, email, password_hash, phone, role) VALUES (%s, %s, %s, %s, %s)",
                (
                    "System Administrator",
                    admin_email,
                    generate_password_hash(admin_pwd, method="pbkdf2:sha256"),
                    "+962 79 000 0001",
                    "admin",
                ),
            )


if __name__ == "__main__":
    init_db()
    backend = "PostgreSQL" if is_postgres() else f"SQLite ({_get_sqlite_path()})"
    print(f"[db.py] Database initialized successfully using {backend}.")
