# Finance Flow (Milestone 3) — Mohamad's Module Documentation
**Owner:** Mohamad Saif-Aldeen Mohamad Issa (`2023902081`)  
**Project:** `CIS382_Fall2026_Group20_Project` | **Branch:** `mohamad-transactions`  
**Deliverable Files (Zero-Conflict Drop-In):**
- `routes/transactions.py`
- `js/transactions.js`

---

## 1. How Zakaria Integrates These Files
Copy these 2 files directly into `CIS382_Fall2026_Group20_Project/` (or unzip `Mohamad_Transactions_Handoff.zip` into the project root):
- `routes/transactions.py` → replaces starter `routes/transactions.py`
- `js/transactions.js` → replaces starter `js/transactions.js`

No changes are needed in `app.py`, `db.py`, `schema.sql`, `index.html`, `style.css`, `routes/auth.py`, `js/auth.js`, `routes/budgets.py`, or `js/budgets.js`.  
All SQL queries use `%s` placeholders and SQLite/PostgreSQL-compatible expressions (`CURRENT_TIMESTAMP`, `COALESCE`, `ROUND`, `NULLIF`), so the same code works locally on SQLite and on Azure PostgreSQL.

---

## 2. API Endpoints (`routes/transactions.py`)
All endpoints require an authenticated session (`@login_required`) and scope records strictly to `get_current_user_id()`.

### Categories (`/api/categories/*`)
| Method | Endpoint | Description | Responses |
|---|---|---|---|
| `GET` | `/api/categories` | Returns all 10 system default categories + logged-in user's custom categories. | `200 { categories }` |
| `POST` | `/api/categories` | Validates `name` (1–60 chars) and `type` (`income` \| `expense`); inserts with `user_id = get_current_user_id()`, `is_default = FALSE`. Blocks duplicates. | `201 { category_id, category }`, `400`, `409` |
| `DELETE` | `/api/categories/<id>` | Deletes a custom category owned by the logged-in user. Blocks deleting system default categories (`403`), other users' categories (`403`), or categories in use by transactions (`409`). | `200 { category_id }`, `403`, `404`, `409` |

### Transactions & Calculation Form #1 (`/api/transactions/*`)
| Method | Endpoint | Description | Responses |
|---|---|---|---|
| `GET` | `/api/transactions` | Lists logged-in user's transactions joined with `categories.name` (newest first) + Calculation Form #1 `summary`. | `200 { transactions, summary }` |
| `GET` | `/api/transactions/summary` | Returns Calculation Form #1 `summary` directly from SQL. | `200 { summary, total_income, total_expenses, net_balance, transaction_count, category_breakdown, income_breakdown }` |
| `POST` | `/api/transactions` | Validates `description`, `amount > 0`, `type` (`income` \| `expense`), accessible `category_id`, and `transaction_date` (`YYYY-MM-DD`); inserts into SQL and returns updated `transaction` + `summary`. | `201 { transaction_id, transaction, summary }`, `400` |
| `PUT` | `/api/transactions/<id>` | Verifies ownership, validates fields, updates transaction, refreshes `updated_at = CURRENT_TIMESTAMP`, and returns updated `transaction` + `summary`. | `200 { transaction, summary }`, `400`, `403`, `404` |
| `DELETE` | `/api/transactions/<id>` | Verifies ownership, deletes transaction, and returns updated `summary`. | `200 { transaction_id, summary }`, `403`, `404` |

---

## 3. Calculation Form #1 — Dashboard & Transactions
All metrics are aggregated directly in SQL for `user_id = get_current_user_id()`:
1. **Total Income:** `SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END)`
2. **Total Expenses:** `SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END)`
3. **Net Balance:** `Total Income - Total Expenses`
4. **Category Breakdown:** Expense spending grouped by `category_id`, computing each category's `total_amount`, `transaction_count`, and `% share`:
   $$\text{percentage} = \text{ROUND}\left(\frac{\sum \text{category amount}}{\text{Total Expenses}} \times 100, 2\right)$$

On the frontend (`js/transactions.js`), every Add, Edit, Delete, or Category change reloads cleanly from SQL with **zero `localStorage` mock data** and immediately updates:
- Dashboard KPIs (`#total-balance`, `#total-income`, `#total-expenses`, `#tx-count`)
- Category Breakdown progress bars (`#category-chart`)
- Recent Transactions list (`#recent-list`)
- Transactions table with Edit & Delete controls (`#tx-list`)
- Custom Categories form & grid (`#page-categories`) plus `#budget-category` dropdown compatibility for Omar's module.

---

## 4. 2-Minute Individual Demo Walkthrough (Week 12)
1. **Login & Empty Dashboard (20s):** Sign in and show the 4 Dashboard KPIs (`Net Balance`, `Total Income`, `Total Expenses`, `Transactions`) initialized from SQL.
2. **Custom Category CRUD (25s):** Open **Categories**, show the 10 seeded default categories, add a custom expense category (e.g., `Subscriptions`), and note default categories cannot be deleted while custom ones can.
3. **Transactions CRUD + Calculation Form #1 (45s):** Open **Transactions**, add an income (`Salary`) and two expenses (`Food`, `Subscriptions`), then switch to **Dashboard** to show the live Net Balance, Income/Expense KPIs, and Category Breakdown percentage bars.
4. **Edit, Delete & SQL Persistence (30s):** Edit a transaction's amount and delete a transaction, refresh the browser page to prove persistence comes strictly from SQL (not `localStorage`), and briefly show `routes/transactions.py` using Zakaria's `@login_required`, `get_current_user_id()`, and `%s` SQL helpers.
