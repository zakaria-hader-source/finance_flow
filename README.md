# CIS382_Fall2026_Group20_Project — Finance Flow (Milestone 3)

**Course:** CIS382 Cloud Computing (Fall 2026–2027) | **Group #20**  
**Naming Standard (Do NOT Rename):** `CIS382_Fall2026_Group20_Project`

---

## Quick-Start Run Guide (3 Steps — Under 5 Minutes)

### Step 1: Create Virtual Environment & Install Dependencies
```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```

### Step 2: Initialize the SQL Database from `schema.sql`
```bash
python db.py
```
- By default, `db.py` creates a local SQLite database (`financeflow.db`) and seeds the 10 default categories so you can start immediately with zero extra installation.
- To run against PostgreSQL (local or Azure Cloud), copy `.env.example` to `.env` and set `DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require`.

### Step 3: Launch the Application
```bash
python app.py
```
Open **http://127.0.0.1:5000** in Chrome, Edge, or Firefox, click **Create Account** to register a real SQL user, and sign in.

---

## Team Module Map & Handoff Instructions

| Team Member | Backend Files | Frontend Files | API Prefix | Status |
|---|---|---|---|---|
| **Zakaria Khaled Mohammad Hader** *(Team Leader — 2022802011)* | `db.py`, `routes/auth.py`, `app.py`, `schema.sql` | `js/auth.js` (Login, Register, Route Guards) | `/api/auth/*` | **LIVE & Verified** |
| **Mohamad Saif-Aldeen Mohamad Issa** *(2023902081)* | `routes/transactions.py` | `js/transactions.js` (Transactions, Categories, Dashboard) | `/api/transactions/*`, `/api/categories/*` | Starter wired & ready |
| **Omar Mohamad-Ali Jameel Al-Jmal** *(2023902032)* | `routes/budgets.py` | `js/budgets.js` (Budgets, Search/Filter, Reports) | `/api/budgets/*`, `/api/reports/*` | Starter wired & ready |

### Using Zakaria's Shared Helpers in Your Routes
Both `routes/transactions.py` and `routes/budgets.py` are already registered in `app.py`:

```python
from db import query_all, query_one, execute
from routes.auth import get_current_user_id, login_required

@transactions_bp.route("/api/transactions", methods=["POST"])
@login_required
def create_transaction():
    user_id = get_current_user_id()
    # Write standard %s placeholders — db.py automatically works on both SQLite and PostgreSQL!
    new_id = execute(
        "INSERT INTO transactions (user_id, category_id, type, amount, transaction_date, description) VALUES (%s, %s, %s, %s, %s, %s)",
        (user_id, category_id, tx_type, amount, tx_date, description),
        returning_col="transaction_id",
    )
    return jsonify({"transaction_id": new_id}), 201
```

In `js/transactions.js` and `js/budgets.js`, use Zakaria's shared frontend helper:
```javascript
const data = await window.FinanceAuth.apiFetch("/api/transactions");
window.FinanceAuth.showToast("Saved!");
```

---

## Git Branching Workflow
```bash
# Mohamad creates his feature branch:
git checkout -b mohamad-transactions

# Omar creates his feature branch:
git checkout -b omar-budgets
```
Once Mohamad and Omar push their branches, Zakaria merges them into `main`, deploys to the cloud, and packages `Group20_Development_Implementation.zip`.

---

## Cloud Deployment Checklist (AWS App Runner + Amazon RDS PostgreSQL)
1. **Database — Amazon RDS for PostgreSQL (Free Tier `db.t3.micro` / `db.t4g.micro`):**
   - Create a PostgreSQL database in AWS RDS (Standard create -> Free tier -> Public access: **Yes** -> create/allow inbound PostgreSQL TCP port `5432` in the DB Security Group).
   - Copy the RDS Endpoint and build your connection string:
     `DATABASE_URL=postgresql://postgres:<YOUR_PASSWORD>@<RDS_ENDPOINT>:5432/postgres?sslmode=require`
2. **Web App — AWS App Runner (Connected to GitHub):**
   - Open **AWS App Runner -> Create service -> Source code repository -> GitHub**.
   - Connect `zakaria-hader-source/finance_flow`, branch **`main`**, deployment trigger **Automatic**.
   - Under **Build settings**, choose **Use a configuration file** (AWS automatically reads `apprunner.yaml` from the repo root).
   - Under **Configure service -> Environment variables**, add:
     - `DATABASE_URL` = your Amazon RDS PostgreSQL URI above *(or omit initially to test with local SQLite first)*
     - `SECRET_KEY` = any long random string (32+ characters)
     - `FLASK_ENV` = `production`
   - Under **Health check**, set Protocol **HTTP** and Path **`/api/health`**.
   - Click **Create & deploy** (~3–5 minutes).
3. **Verify Live HTTPS Deployment:**
   - Open `https://<your-service>.awsapprunner.com/api/health` and confirm `"status": "ok"` and `"database": "postgresql"`.
   - Open the root HTTPS URL, register an account, and test Transactions (Calc Form #1) + Budgets & Reports (Calc Form #2).

*(Alternative: For **AWS Elastic Beanstalk**, upload `Group20_Development_Implementation.zip` or connect GitHub using the Python 3.11+ platform — `Procfile` and `application = app` in `app.py` are already pre-configured.)*
