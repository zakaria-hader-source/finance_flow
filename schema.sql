-- ============================================================================
-- CIS382 Cloud Computing — Fall 2026–2027 | Group #20
-- Project & Solution Name: CIS382_Fall2026_Group20_Project
-- Application Name: Finance Flow
-- Schema initialized by db.py (compatible with local SQLite & Azure PostgreSQL)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    user_id        SERIAL PRIMARY KEY,
    full_name      VARCHAR(100) NOT NULL,
    email          VARCHAR(150) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    phone          VARCHAR(30),
    role           VARCHAR(20)  NOT NULL DEFAULT 'user',
    created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
    category_id    SERIAL PRIMARY KEY,
    user_id        INTEGER      REFERENCES users(user_id) ON DELETE CASCADE,
    name           VARCHAR(60)  NOT NULL,
    type           VARCHAR(10)  NOT NULL CHECK (type IN ('income', 'expense')),
    is_default     BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS transactions (
    transaction_id   SERIAL PRIMARY KEY,
    user_id          INTEGER        NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    category_id      INTEGER        NOT NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
    type             VARCHAR(10)    NOT NULL CHECK (type IN ('income', 'expense')),
    amount           NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    transaction_date DATE           NOT NULL,
    description      VARCHAR(200)   NOT NULL,
    created_at       TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS budgets (
    budget_id      SERIAL PRIMARY KEY,
    user_id        INTEGER        NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    category_id    INTEGER        NOT NULL REFERENCES categories(category_id) ON DELETE CASCADE,
    month          SMALLINT       NOT NULL CHECK (month BETWEEN 1 AND 12),
    year           SMALLINT       NOT NULL CHECK (year >= 2020),
    limit_amount   NUMERIC(12, 2) NOT NULL CHECK (limit_amount > 0),
    UNIQUE (user_id, category_id, month, year)
);

CREATE TABLE IF NOT EXISTS alerts (
    alert_id       SERIAL PRIMARY KEY,
    user_id        INTEGER      NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    budget_id      INTEGER      NOT NULL REFERENCES budgets(budget_id) ON DELETE CASCADE,
    message        VARCHAR(255) NOT NULL,
    is_read        BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions (user_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_budgets_user_period    ON budgets (user_id, year, month);
CREATE INDEX IF NOT EXISTS idx_alerts_user_read       ON alerts (user_id, is_read);
