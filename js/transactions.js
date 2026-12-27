"use strict";

/**
 * js/transactions.js — Transactions, Categories & Calculation Form #1 Frontend Module
 * Owner: Mohamad Saif-Aldeen Mohamad Issa (Student ID: 2023902081)
 * Project: CIS382_Fall2026_Group20_Project (Finance Flow — Milestone 3)
 *
 * Connected via window.FinanceAuth.apiFetch() to live SQL endpoints in routes/transactions.py:
 *   - GET / POST / DELETE  /api/categories/*
 *   - GET / POST / PUT / DELETE  /api/transactions/*
 *
 * Zero localStorage mock data — all state reloads directly from SQL.
 */

window.TransactionsModule = (function () {
  const $ = (id) => document.getElementById(id);

  const CHART_COLORS = [
    "#43d6a0",
    "#5aa9ff",
    "#f4c773",
    "#ff8289",
    "#b388ff",
    "#4dd0e1",
    "#ffab70",
    "#80cbc4",
  ];

  const state = {
    activeUserId: null,
    categories: [],
    transactions: [],
    summary: {
      total_income: 0,
      total_expenses: 0,
      net_balance: 0,
      transaction_count: 0,
      category_breakdown: [],
      income_breakdown: [],
    },
    editingTxId: null,
    pendingDeleteTxId: null,
    pendingDeleteCatId: null,
    initializedDom: false,
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatCurrency(amount) {
    const num = Number(amount) || 0;
    const formatted = Math.abs(num).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return num < 0 ? `-$${formatted}` : `$${formatted}`;
  }

  function todayIsoDate() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function ensureStyles() {
    if ($("tx-module-styles")) return;
    const style = document.createElement("style");
    style.id = "tx-module-styles";
    style.textContent = `
      .tx-form-actions { display: flex; gap: 8px; align-items: center; }
      .tx-form-actions .button { flex: 1; }
      .tx-table-wrap { width: 100%; overflow-x: auto; }
      .tx-table { width: 100%; border-collapse: collapse; font-size: 13px; }
      .tx-table th {
        text-align: left; padding: 10px 8px; color: var(--muted);
        font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;
        border-bottom: 1px solid var(--border); white-space: nowrap;
      }
      .tx-table td {
        padding: 11px 8px; border-bottom: 1px solid var(--border);
        vertical-align: middle;
      }
      .tx-table tr:last-child td { border-bottom: 0; }
      .tx-table .tx-col-amount { text-align: right; font-weight: 700; white-space: nowrap; }
      .tx-table .tx-col-actions { text-align: right; white-space: nowrap; }
      .tx-desc-cell { font-weight: 600; color: var(--text); max-width: 240px; word-break: break-word; }
      .tx-date-cell { color: var(--muted); white-space: nowrap; font-size: 12px; }
      .tx-actions-group { display: inline-flex; gap: 6px; align-items: center; justify-content: flex-end; }
      .tx-btn-sm {
        height: 28px; padding: 0 10px; border-radius: 7px; font-size: 12px; font-weight: 600;
        border: 1px solid var(--border); background: var(--raised); color: var(--text); cursor: pointer;
      }
      .tx-btn-sm:hover { border-color: var(--green); }
      .tx-btn-danger {
        background: var(--red-soft); color: var(--red); border-color: rgba(255, 130, 137, 0.35);
      }
      .tx-btn-danger:hover { border-color: var(--red); }
      .tx-btn-confirm {
        background: var(--red); color: #ffffff; border-color: var(--red);
      }
      .tx-breakdown-list { display: grid; gap: 12px; }
      .tx-breakdown-row { display: grid; gap: 6px; }
      .tx-breakdown-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px;
      }
      .tx-breakdown-label { display: flex; align-items: center; gap: 8px; font-weight: 600; min-width: 0; }
      .tx-color-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
      .tx-breakdown-meta { display: flex; align-items: center; gap: 8px; white-space: nowrap; font-size: 12px; }
      .tx-bar-track {
        height: 8px; border-radius: 99px; background: var(--bg);
        border: 1px solid var(--border); overflow: hidden;
      }
      .tx-bar-fill { height: 100%; border-radius: 99px; transition: width 0.25s ease; }
      .tx-breakdown-footer {
        display: flex; justify-content: space-between; padding-top: 10px; margin-top: 4px;
        border-top: 1px solid var(--border); font-size: 12px; color: var(--muted);
      }
      .tx-recent-list { display: grid; gap: 9px; }
      .tx-recent-item {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 10px 12px; border-radius: 10px; background: var(--raised); border: 1px solid var(--border);
      }
      .tx-recent-info { min-width: 0; }
      .tx-recent-title {
        display: block; font-weight: 600; color: var(--text);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .tx-recent-sub { display: block; font-size: 11px; color: var(--muted); margin-top: 2px; }
      .tx-recent-amount { font-weight: 700; white-space: nowrap; }
      .tx-cat-form {
        display: grid; grid-template-columns: 1fr 160px auto; gap: 10px;
        align-items: end; margin: 14px 0 6px; max-width: 640px;
      }
      .cat-chip { gap: 10px; }
      .cat-chip-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .cat-chip-info strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .cat-chip-tag { font-size: 10px; color: var(--muted); }
      .cat-chip-actions { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .tx-cat-del-btn {
        height: 24px; min-width: 24px; padding: 0 7px; border-radius: 6px;
        border: 1px solid rgba(255, 130, 137, 0.35); background: var(--red-soft); color: var(--red);
        font-size: 12px; font-weight: 700; line-height: 1; cursor: pointer;
      }
      .tx-cat-del-btn:hover { border-color: var(--red); }
      .tx-cat-del-confirm {
        background: var(--red); color: #ffffff; border-color: var(--red); font-size: 11px;
      }
      @media (max-width: 640px) {
        .tx-cat-form { grid-template-columns: 1fr; }
        .tx-table th:nth-child(3), .tx-table td:nth-child(3) { display: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureCategoriesForm() {
    const page = $("page-categories");
    if (!page) return;
    const panel = page.querySelector(".panel");
    const grid = $("categories-list");
    if (!panel || !grid || $("category-form")) return;

    const intro = panel.querySelector("p.muted-text");
    if (intro) {
      intro.innerHTML =
        "Default categories are seeded automatically by <code>db.py</code>. Create or delete your custom categories below.";
    }

    const form = document.createElement("form");
    form.id = "category-form";
    form.className = "tx-cat-form";
    form.noValidate = true;
    form.innerHTML = `
      <div>
        <label class="field-label" for="cat-name">New Category Name</label>
        <input id="cat-name" type="text" maxlength="60" placeholder="e.g. Subscriptions, Bonus" required>
      </div>
      <div>
        <label class="field-label" for="cat-type">Type</label>
        <select id="cat-type">
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
      </div>
      <button class="button button-primary" id="cat-submit" type="submit">Add Category</button>
    `;

    const err = document.createElement("p");
    err.id = "cat-error";
    err.className = "form-error";
    err.setAttribute("role", "alert");

    panel.insertBefore(form, grid);
    panel.insertBefore(err, grid);

    form.addEventListener("submit", handleCategorySubmit);
  }

  function ensureTxFormEnhancements() {
    const txForm = $("tx-form");
    if (!txForm) return;

    if ($("tx-date") && !$("tx-date").value) {
      $("tx-date").value = todayIsoDate();
    }

    const submitBtn = $("tx-submit");
    if (submitBtn && !$("tx-cancel-edit")) {
      const wrapper = document.createElement("div");
      wrapper.className = "tx-form-actions";
      submitBtn.classList.remove("full-width");
      submitBtn.parentNode.insertBefore(wrapper, submitBtn);
      wrapper.appendChild(submitBtn);

      const cancelBtn = document.createElement("button");
      cancelBtn.id = "tx-cancel-edit";
      cancelBtn.type = "button";
      cancelBtn.className = "button button-secondary hidden";
      cancelBtn.textContent = "Cancel";
      cancelBtn.addEventListener("click", () => {
        resetTxForm();
        window.FinanceAuth.showToast("Edit cancelled.");
      });
      wrapper.appendChild(cancelBtn);
    }

    if ($("tx-type")) {
      $("tx-type").addEventListener("change", () => {
        populateTxCategoryDropdown($("tx-type").value);
      });
    }

    txForm.addEventListener("submit", handleTxSubmit);
  }

  function populateTxCategoryDropdown(txType, preferredCategoryId = null) {
    const select = $("tx-category");
    if (!select) return;

    const currentVal = preferredCategoryId !== null ? String(preferredCategoryId) : select.value;
    const matching = state.categories.filter((c) => c.type === txType);
    const list = matching.length > 0 ? matching : state.categories;

    // Ensure an edited transaction's category remains selectable even if its type differs
    let optionsList = list;
    if (
      preferredCategoryId !== null &&
      !list.some((c) => String(c.category_id) === String(preferredCategoryId))
    ) {
      const exact = state.categories.find(
        (c) => String(c.category_id) === String(preferredCategoryId)
      );
      if (exact) {
        optionsList = [exact, ...list];
      }
    }

    if (optionsList.length === 0) {
      select.innerHTML = `<option value="">No categories available</option>`;
      return;
    }

    select.innerHTML = optionsList
      .map(
        (c) =>
          `<option value="${c.category_id}">${escapeHtml(c.name)} (${escapeHtml(c.type)})</option>`
      )
      .join("");

    if (currentVal && optionsList.some((c) => String(c.category_id) === currentVal)) {
      select.value = currentVal;
    }
  }

  function populateBudgetCategoryDropdown() {
    const select = $("budget-category");
    if (!select) return;
    const prev = select.value;
    const expenseCats = state.categories.filter((c) => c.type === "expense");
    select.innerHTML = expenseCats
      .map((c) => `<option value="${c.category_id}">${escapeHtml(c.name)}</option>`)
      .join("");
    if (prev && expenseCats.some((c) => String(c.category_id) === prev)) {
      select.value = prev;
    }
  }

  function renderCategories() {
    const cats = state.categories;
    const customCount = cats.filter((c) => !c.is_default).length;

    if ($("cat-count")) {
      $("cat-count").textContent =
        customCount > 0 ? `${cats.length} loaded (${customCount} custom)` : `${cats.length} loaded`;
    }

    const activeType = $("tx-type") ? $("tx-type").value : "expense";
    populateTxCategoryDropdown(activeType);
    populateBudgetCategoryDropdown();

    const container = $("categories-list");
    if (!container) return;

    if (cats.length === 0) {
      container.innerHTML = `<div class="empty-box">No categories found in SQL.</div>`;
      return;
    }

    container.innerHTML = cats
      .map((c) => {
        const isConfirming = state.pendingDeleteCatId === c.category_id;
        let deleteControl = "";
        if (!c.is_default) {
          if (isConfirming) {
            deleteControl = `
              <button type="button" class="tx-cat-del-btn tx-cat-del-confirm"
                data-action="confirm-delete-category" data-id="${c.category_id}"
                title="Confirm delete">Confirm</button>
              <button type="button" class="tx-btn-sm"
                data-action="cancel-delete-category" title="Cancel">✕</button>
            `;
          } else {
            deleteControl = `
              <button type="button" class="tx-cat-del-btn"
                data-action="delete-category" data-id="${c.category_id}"
                title="Delete custom category" aria-label="Delete ${escapeHtml(c.name)}">×</button>
            `;
          }
        }

        return `
          <div class="cat-chip">
            <div class="cat-chip-info">
              <strong>${escapeHtml(c.name)}</strong>
              <span class="cat-chip-tag">${c.is_default ? "Default" : "Custom"}</span>
            </div>
            <div class="cat-chip-actions">
              <span class="badge badge-${escapeHtml(c.type)}">${escapeHtml(c.type)}</span>
              ${deleteControl}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderDashboard() {
    const summary = state.summary || {};
    const txs = state.transactions || [];
    const totalIncome = Number(summary.total_income) || 0;
    const totalExpenses = Number(summary.total_expenses) || 0;
    const netBalance =
      summary.net_balance !== undefined ? Number(summary.net_balance) : totalIncome - totalExpenses;
    const txCount =
      summary.transaction_count !== undefined ? Number(summary.transaction_count) : txs.length;

    if ($("total-balance")) {
      const balEl = $("total-balance");
      balEl.textContent = formatCurrency(netBalance);
      balEl.classList.toggle("text-green", netBalance > 0);
      balEl.classList.toggle("text-red", netBalance < 0);
    }
    if ($("total-income")) {
      $("total-income").textContent = formatCurrency(totalIncome);
    }
    if ($("total-expenses")) {
      $("total-expenses").textContent = formatCurrency(totalExpenses);
    }
    if ($("tx-count")) {
      $("tx-count").textContent = String(txCount);
    }

    // Category Breakdown Chart (Calculation Form #1)
    const chartEl = $("category-chart");
    if (chartEl) {
      const breakdown = summary.category_breakdown || [];
      const incomeBreakdown = summary.income_breakdown || [];

      if (breakdown.length === 0) {
        chartEl.classList.add("empty-box");
        const incomeNote =
          incomeBreakdown.length > 0
            ? `<br><span>Recorded income: <strong>${formatCurrency(totalIncome)}</strong> across ${incomeBreakdown.length} category(ies).</span>`
            : "";
        chartEl.innerHTML =
          `No expense transactions recorded yet. Add an expense to view your category breakdown.${incomeNote}`;
      } else {
        chartEl.classList.remove("empty-box");
        const rowsHtml = breakdown
          .map((item, idx) => {
            const color = CHART_COLORS[idx % CHART_COLORS.length];
            const pct = Math.max(0, Math.min(100, Number(item.percentage) || 0));
            const count = Number(item.transaction_count) || 0;
            const amount = Number(item.total_amount ?? item.amount) || 0;
            return `
              <div class="tx-breakdown-row">
                <div class="tx-breakdown-head">
                  <span class="tx-breakdown-label">
                    <span class="tx-color-dot" style="background:${color}"></span>
                    <span>${escapeHtml(item.category_name || item.name)}</span>
                    <span class="muted-text">(${count})</span>
                  </span>
                  <span class="tx-breakdown-meta">
                    <strong>${formatCurrency(amount)}</strong>
                    <span class="pill">${pct.toFixed(1)}%</span>
                  </span>
                </div>
                <div class="tx-bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
                  <div class="tx-bar-fill" style="width:${pct}%; background:${color}"></div>
                </div>
              </div>
            `;
          })
          .join("");

        chartEl.innerHTML = `
          <div class="tx-breakdown-list">
            ${rowsHtml}
            <div class="tx-breakdown-footer">
              <span>${breakdown.length} expense ${breakdown.length === 1 ? "category" : "categories"}</span>
              <strong>Total Spending: ${formatCurrency(totalExpenses)}</strong>
            </div>
          </div>
        `;
      }
    }

    // Recent Transactions (Latest 5)
    const recentEl = $("recent-list");
    if (recentEl) {
      if (txs.length === 0) {
        recentEl.classList.add("empty-box");
        recentEl.textContent = "No transactions recorded yet for your account.";
      } else {
        recentEl.classList.remove("empty-box");
        recentEl.innerHTML = `
          <div class="tx-recent-list">
            ${txs
              .slice(0, 5)
              .map((tx) => {
                const isIncome = tx.type === "income";
                const sign = isIncome ? "+" : "-";
                const cls = isIncome ? "text-green" : "text-red";
                return `
                  <div class="tx-recent-item">
                    <div class="tx-recent-info">
                      <span class="tx-recent-title">${escapeHtml(tx.description)}</span>
                      <span class="tx-recent-sub">${escapeHtml(tx.category_name)} · ${escapeHtml(tx.transaction_date)}</span>
                    </div>
                    <span class="tx-recent-amount ${cls}">${sign}${formatCurrency(tx.amount)}</span>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;
      }
    }
  }

  function renderTransactions() {
    const txs = state.transactions || [];
    const statusPill = $("tx-module-status");
    if (statusPill) {
      statusPill.textContent = `${txs.length} ${txs.length === 1 ? "entry" : "entries"}`;
    }

    const listEl = $("tx-list");
    if (!listEl) return;

    if (txs.length === 0) {
      listEl.classList.add("empty-box");
      listEl.innerHTML =
        "No transactions recorded yet. Use the form on the left to add your first income or expense.";
      return;
    }

    listEl.classList.remove("empty-box");
    const rowsHtml = txs
      .map((tx) => {
        const isIncome = tx.type === "income";
        const sign = isIncome ? "+" : "-";
        const amtCls = isIncome ? "text-green" : "text-red";
        const isConfirming = state.pendingDeleteTxId === tx.transaction_id;

        const actionsHtml = isConfirming
          ? `
            <button type="button" class="tx-btn-sm tx-btn-confirm" data-action="confirm-delete" data-id="${tx.transaction_id}">Confirm</button>
            <button type="button" class="tx-btn-sm" data-action="cancel-delete" data-id="${tx.transaction_id}">Cancel</button>
          `
          : `
            <button type="button" class="tx-btn-sm" data-action="edit" data-id="${tx.transaction_id}">Edit</button>
            <button type="button" class="tx-btn-sm tx-btn-danger" data-action="delete" data-id="${tx.transaction_id}">Delete</button>
          `;

        return `
          <tr>
            <td class="tx-date-cell">${escapeHtml(tx.transaction_date)}</td>
            <td class="tx-desc-cell">${escapeHtml(tx.description)}</td>
            <td>${escapeHtml(tx.category_name)}</td>
            <td><span class="badge badge-${escapeHtml(tx.type)}">${escapeHtml(tx.type)}</span></td>
            <td class="tx-col-amount ${amtCls}">${sign}${formatCurrency(tx.amount)}</td>
            <td class="tx-col-actions">
              <div class="tx-actions-group">${actionsHtml}</div>
            </td>
          </tr>
        `;
      })
      .join("");

    listEl.innerHTML = `
      <div class="tx-table-wrap">
        <table class="tx-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Category</th>
              <th>Type</th>
              <th style="text-align:right">Amount</th>
              <th style="text-align:right">Actions</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  function resetTxForm() {
    state.editingTxId = null;
    if ($("tx-id")) $("tx-id").value = "";
    if ($("tx-form")) $("tx-form").reset();
    if ($("tx-type")) $("tx-type").value = "expense";
    if ($("tx-date")) $("tx-date").value = todayIsoDate();
    if ($("tx-error")) $("tx-error").textContent = "";
    if ($("tx-form-title")) $("tx-form-title").textContent = "Add Transaction";
    if ($("tx-submit")) $("tx-submit").textContent = "Add Transaction";
    if ($("tx-cancel-edit")) $("tx-cancel-edit").classList.add("hidden");
    populateTxCategoryDropdown("expense");
  }

  function startEditTransaction(txId) {
    const tx = state.transactions.find((item) => item.transaction_id === txId);
    if (!tx) return;

    state.editingTxId = tx.transaction_id;
    state.pendingDeleteTxId = null;

    if ($("tx-id")) $("tx-id").value = String(tx.transaction_id);
    if ($("tx-desc")) $("tx-desc").value = tx.description;
    if ($("tx-amount")) $("tx-amount").value = Number(tx.amount).toFixed(2);
    if ($("tx-type")) $("tx-type").value = tx.type;
    populateTxCategoryDropdown(tx.type, tx.category_id);
    if ($("tx-date")) $("tx-date").value = tx.transaction_date;
    if ($("tx-error")) $("tx-error").textContent = "";

    if ($("tx-form-title")) $("tx-form-title").textContent = "Edit Transaction";
    if ($("tx-submit")) $("tx-submit").textContent = "Save Changes";
    if ($("tx-cancel-edit")) $("tx-cancel-edit").classList.remove("hidden");

    const formPanel = $("tx-form") ? $("tx-form").closest(".panel") : null;
    if (formPanel && typeof formPanel.scrollIntoView === "function") {
      formPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    if ($("tx-desc")) $("tx-desc").focus();
  }

  async function loadCategories() {
    try {
      const data = await window.FinanceAuth.apiFetch("/api/categories");
      state.categories = data.categories || [];
      renderCategories();
    } catch (err) {
      console.error("Failed to load categories:", err);
    }
  }

  async function loadTransactions() {
    try {
      const data = await window.FinanceAuth.apiFetch("/api/transactions");
      state.transactions = data.transactions || [];
      state.summary = data.summary || state.summary;
      renderDashboard();
      renderTransactions();
    } catch (err) {
      console.error("Failed to fetch /api/transactions:", err);
    }
  }

  async function handleTxSubmit(e) {
    e.preventDefault();
    const errorEl = $("tx-error");
    if (errorEl) errorEl.textContent = "";

    const description = ($("tx-desc")?.value || "").trim();
    const amountRaw = $("tx-amount")?.value || "";
    const amount = Number(amountRaw);
    const type = $("tx-type")?.value || "expense";
    const categoryId = Number($("tx-category")?.value);
    const transactionDate = ($("tx-date")?.value || "").trim();

    if (!description) {
      if (errorEl) errorEl.textContent = "Please enter a transaction description.";
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      if (errorEl) errorEl.textContent = "Please enter a valid amount greater than 0.";
      return;
    }
    if (!categoryId) {
      if (errorEl) errorEl.textContent = "Please select a category.";
      return;
    }
    if (!transactionDate) {
      if (errorEl) errorEl.textContent = "Please select a transaction date.";
      return;
    }

    const editId = $("tx-id")?.value ? Number($("tx-id").value) : null;
    const isEdit = Boolean(editId);
    const payload = {
      description,
      amount: Math.round(amount * 100) / 100,
      type,
      category_id: categoryId,
      transaction_date: transactionDate,
    };

    const submitBtn = $("tx-submit");
    if (submitBtn) submitBtn.disabled = true;

    try {
      await window.FinanceAuth.apiFetch(
        isEdit ? `/api/transactions/${editId}` : "/api/transactions",
        {
          method: isEdit ? "PUT" : "POST",
          body: JSON.stringify(payload),
        }
      );

      resetTxForm();
      await loadTransactions();
      window.FinanceAuth.showToast(
        isEdit ? "Transaction updated in SQL." : "Transaction saved to SQL."
      );
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function executeDeleteTransaction(txId) {
    try {
      await window.FinanceAuth.apiFetch(`/api/transactions/${txId}`, {
        method: "DELETE",
      });
      if (state.editingTxId === txId) {
        resetTxForm();
      }
      state.pendingDeleteTxId = null;
      await loadTransactions();
      window.FinanceAuth.showToast("Transaction deleted.");
    } catch (err) {
      state.pendingDeleteTxId = null;
      renderTransactions();
      window.FinanceAuth.showToast(err.message);
    }
  }

  async function handleCategorySubmit(e) {
    e.preventDefault();
    const errorEl = $("cat-error");
    if (errorEl) errorEl.textContent = "";

    const name = ($("cat-name")?.value || "").trim();
    const type = $("cat-type")?.value || "expense";

    if (!name) {
      if (errorEl) errorEl.textContent = "Please enter a category name.";
      return;
    }

    const submitBtn = $("cat-submit");
    if (submitBtn) submitBtn.disabled = true;

    try {
      await window.FinanceAuth.apiFetch("/api/categories", {
        method: "POST",
        body: JSON.stringify({ name, type }),
      });

      if ($("cat-name")) $("cat-name").value = "";
      await loadCategories();
      window.FinanceAuth.showToast(`Category "${name}" added.`);
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function executeDeleteCategory(catId) {
    const errorEl = $("cat-error");
    if (errorEl) errorEl.textContent = "";

    try {
      await window.FinanceAuth.apiFetch(`/api/categories/${catId}`, {
        method: "DELETE",
      });
      state.pendingDeleteCatId = null;
      await loadCategories();
      window.FinanceAuth.showToast("Custom category deleted.");
    } catch (err) {
      state.pendingDeleteCatId = null;
      renderCategories();
      if (errorEl) errorEl.textContent = err.message;
      window.FinanceAuth.showToast(err.message);
    }
  }

  function bindDelegatedActions() {
    const txList = $("tx-list");
    if (txList) {
      txList.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-action]");
        if (!btn) return;
        const action = btn.dataset.action;
        const id = Number(btn.dataset.id);

        if (action === "edit") {
          startEditTransaction(id);
        } else if (action === "delete") {
          state.pendingDeleteTxId = id;
          renderTransactions();
        } else if (action === "cancel-delete") {
          state.pendingDeleteTxId = null;
          renderTransactions();
        } else if (action === "confirm-delete") {
          executeDeleteTransaction(id);
        }
      });
    }

    const catList = $("categories-list");
    if (catList) {
      catList.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-action]");
        if (!btn) return;
        const action = btn.dataset.action;
        const id = Number(btn.dataset.id);

        if (action === "delete-category") {
          state.pendingDeleteCatId = id;
          renderCategories();
        } else if (action === "cancel-delete-category") {
          state.pendingDeleteCatId = null;
          renderCategories();
        } else if (action === "confirm-delete-category") {
          executeDeleteCategory(id);
        }
      });
    }
  }

  function ensureDomReady() {
    if (state.initializedDom) return;
    ensureStyles();
    ensureCategoriesForm();
    ensureTxFormEnhancements();
    bindDelegatedActions();
    state.initializedDom = true;
  }

  function onViewEnter(pageName) {
    ensureDomReady();

    const user =
      window.FinanceAuth && typeof window.FinanceAuth.getUser === "function"
        ? window.FinanceAuth.getUser()
        : null;
    const uid = user ? user.user_id : null;

    if (uid !== state.activeUserId) {
      state.activeUserId = uid;
      state.pendingDeleteTxId = null;
      state.pendingDeleteCatId = null;
      if ($("cat-error")) $("cat-error").textContent = "";
      resetTxForm();
    }

    if (["dashboard", "transactions", "categories", "budgets", "reports"].includes(pageName)) {
      loadCategories();
    }
    if (["dashboard", "transactions"].includes(pageName)) {
      loadTransactions();
    }
  }

  document.addEventListener("DOMContentLoaded", ensureDomReady);

  return {
    onViewEnter,
    refresh: () => Promise.all([loadCategories(), loadTransactions()]),
  };
})();
