/* Finance Flow - Budgets & Filtered Reports (Calculation Form #2)
   Owner: Omar Al-Jmal. All data comes from the Flask API (no localStorage). */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US",
    { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let reportRows = [];

  // Escape user text before putting it in innerHTML (prevents XSS).
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Zakaria's apiFetch returns parsed JSON and throws on errors.
  const api = (url, options) => window.FinanceAuth.apiFetch(url, options);

  function message(id, text, isError) {
    const el = $(id);
    if (!el) return;
    el.textContent = text;
    el.style.color = isError ? "var(--red)" : "var(--green)";
  }

  // ---------- build the UI (uses Zakaria's existing elements) ----------
  function buildBudgets() {
    const form = $("budget-form");
    const list = $("budget-list");
    if (!form || !list) return;
    const now = new Date();
    const month = document.createElement("div");
    month.innerHTML = `<label class="field-label" for="budget-month">Month</label>
      <input id="budget-month" type="month" required>`;
    form.insertBefore(month, form.querySelector("button"));
    form.style.gridTemplateColumns = "repeat(auto-fit, minmax(150px, 1fr))";
    $("budget-month").value = monthValue(now);

    list.classList.remove("empty-box");
    list.innerHTML = "";
    const extra = document.createElement("div");
    extra.innerHTML = `<p id="ob-msg" role="status"></p><div id="ob-alerts"></div>`;
    list.before(extra);

    form.addEventListener("submit", saveBudget);
    $("budget-month").addEventListener("change", loadBudgets);
    list.addEventListener("click", deleteBudget);
    $("ob-alerts").addEventListener("click", readAlert);
  }

  function monthValue(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  function buildReports() {
    const page = $("reports-container");
    if (!page) return;
    page.classList.remove("empty-box");
    const now = new Date();
    const first = monthValue(now) + "-01";
    const last = monthValue(now) + "-" + new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    page.innerHTML = `
      <form id="ob-filters" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;align-items:end">
        <label>From <input type="date" name="from" value="${first}"></label>
        <label>To <input type="date" name="to" value="${last}"></label>
        <label>Category <select name="category_id"></select></label>
        <label>Type <select name="type">
          <option value="">All</option><option value="income">Income</option>
          <option value="expense">Expense</option></select></label>
        <label>Min ($) <input type="number" name="min_amount" min="0" step="0.01"></label>
        <label>Max ($) <input type="number" name="max_amount" min="0" step="0.01"></label>
        <button type="submit" class="button button-primary">Apply Filters</button>
        <button type="reset" class="button button-secondary">Reset</button>
        <button type="button" class="button button-secondary" id="ob-csv">Export CSV</button>
        <button type="button" class="button button-secondary" id="ob-pdf">Print / PDF</button>
      </form>
      <p id="ob-report-msg" role="status"></p>
      <div id="ob-report"></div>`;
    const form = $("ob-filters");
    form.addEventListener("submit", (e) => { e.preventDefault(); loadReport(); });
    form.addEventListener("reset", () => setTimeout(loadReport, 0));
    $("ob-csv").addEventListener("click", exportCsv);
    $("ob-pdf").addEventListener("click", () => window.print());
  }

  // ---------- budgets ----------
  async function loadCategories() {
    const { categories } = await api("/api/categories");
    const option = (c) => `<option value="${c.category_id}">${esc(c.name)}</option>`;
    const budgetSelect = $("budget-category");
    const filterSelect = document.querySelector("#ob-filters [name=category_id]");
    if (budgetSelect) {
      const keep = budgetSelect.value;
      budgetSelect.innerHTML = categories.filter((c) => c.type === "expense").map(option).join("");
      if (keep) budgetSelect.value = keep;
    }
    if (filterSelect) {
      const keep = filterSelect.value;
      filterSelect.innerHTML = '<option value="">All</option>' + categories.map(option).join("");
      filterSelect.value = keep;
    }
  }

  async function loadBudgets() {
    if (!$("budget-month") || !$("budget-month").value) return;
    const [year, month] = $("budget-month").value.split("-").map(Number);
    try {
      const { budgets, alerts } = await api(`/api/budgets?month=${month}&year=${year}`);
      $("ob-alerts").innerHTML = alerts.map((a) =>
        `<p class="guard-notice">${esc(a.message)}
         <button type="button" class="link-btn" data-read="${a.alert_id}">Mark read</button></p>`).join("");
      $("budget-list").innerHTML = budgets.length ? budgets.map(card).join("")
        : "<p>No budgets for this month yet.</p>";
    } catch (err) { message("ob-msg", err.message, true); }
  }

  function card(b) {
    const color = { ok: "var(--green)", warning: "var(--amber)", over: "var(--red)" }[b.status];
    const badge = { ok: "On Track", warning: "Warning", over: "Over Budget" }[b.status];
    return `
      <div style="border:1px solid ${color};border-radius:12px;padding:12px;margin:10px 0">
        <strong>${esc(b.category_name)}</strong>
        <span style="background:${color};color:var(--bg);border-radius:8px;padding:2px 8px;margin-inline-start:8px">${badge}</span>
        <div style="background:#8884;border-radius:6px;height:10px;margin:8px 0">
          <div style="width:${Math.min(b.usage_pct, 100)}%;background:${color};height:10px;border-radius:6px"></div>
        </div>
        <div>Limit ${fmt(b.limit_amount)} · Spent ${fmt(b.spent)} ·
             Remaining ${fmt(b.remaining)} · Usage ${b.usage_pct}%</div>
        <button type="button" class="button button-secondary" data-delete="${b.budget_id}">Delete</button>
      </div>`;
  }

  async function saveBudget(event) {
    event.preventDefault();
    const [year, month] = $("budget-month").value.split("-").map(Number);
    try {
      const res = await api("/api/budgets", {
        method: "POST",
        body: JSON.stringify({
          category_id: Number($("budget-category").value), month, year,
          limit_amount: $("budget-limit").value
        })
      });
      message("ob-msg", res.message, false);
      $("budget-limit").value = "";
      await loadBudgets();
    } catch (err) { message("ob-msg", err.message, true); }
  }

  async function deleteBudget(event) {
    const id = event.target.dataset.delete;
    if (!id || !window.confirm("Delete this budget?")) return;
    try {
      await api("/api/budgets/" + id, { method: "DELETE" });
      await loadBudgets();
    } catch (err) { message("ob-msg", err.message, true); }
  }

  async function readAlert(event) {
    const id = event.target.dataset.read;
    if (!id) return;
    try {
      await api(`/api/budgets/alerts/${id}/read`, { method: "PATCH" });
      await loadBudgets();
    } catch (err) { message("ob-msg", err.message, true); }
  }

  // ---------- report ----------
  async function loadReport() {
    if (!$("ob-filters")) return;
    const query = new URLSearchParams();
    new FormData($("ob-filters")).forEach((v, k) => { if (v) query.append(k, v); });
    try {
      const data = await api("/api/reports/monthly?" + query);
      reportRows = data.transactions;
      message("ob-report-msg", "", false);
      renderReport(data);
    } catch (err) {
      reportRows = [];
      $("ob-report").innerHTML = "";
      message("ob-report-msg", err.message, true);
    }
  }

  function table(headers, rows) {
    return `<div style="overflow-x:auto"><table style="width:100%">
      <thead><tr>${headers.map((h) => `<th align="left">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div>`;
  }

  function renderReport({ totals, category_breakdown, transactions }) {
    $("ob-report").innerHTML =
      `<p><strong>Count:</strong> ${totals.count} · <strong>Income:</strong> ${fmt(totals.total_income)} ·
       <strong>Expenses:</strong> ${fmt(totals.total_expenses)} ·
       <strong>Net Cash Flow:</strong> ${fmt(totals.net_cash_flow)}</p>
       <h3>Category Breakdown</h3>` +
      table(["Category", "Type", "Count", "Total"],
        category_breakdown.map((c) => [c.category_name, c.type, c.count, fmt(c.total)])) +
      "<h3>Transactions</h3>" +
      table(["Date", "Description", "Category", "Type", "Amount"],
        transactions.map((t) => [t.date, t.description, t.category_name, t.type, fmt(t.amount)]));
  }

  function exportCsv() {
    if (!reportRows.length) return message("ob-report-msg", "Nothing to export.", true);
    const cell = (v) => {
      let s = String(v);
      if (/^[=+\-@]/.test(s)) s = "'" + s; // block spreadsheet formula injection
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const lines = [["Date", "Description", "Category", "Type", "Amount"]].concat(
      reportRows.map((t) => [t.date, t.description, t.category_name, t.type, t.amount.toFixed(2)]));
    const blob = new Blob(["\ufeff" + lines.map((l) => l.map(cell).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "finance-flow-report.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  // ---------- start & refresh ----------
  // js/auth.js calls this every time a protected page is opened.
  async function onViewEnter(pageName) {
    if (pageName !== "budgets" && pageName !== "reports") return;
    try {
      await loadCategories();
      await (pageName === "budgets" ? loadBudgets() : loadReport());
    } catch (err) { console.error(err); }
  }

  document.addEventListener("DOMContentLoaded", () => {
    buildBudgets();
    buildReports();
  });

  window.BudgetsModule = { onViewEnter };
})();
