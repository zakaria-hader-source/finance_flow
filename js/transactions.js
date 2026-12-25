"use strict";

/**
 * js/transactions.js — Starter Frontend Module (Owner: Mohamad Saif-Aldeen Mohamad Issa)
 * Project: CIS382_Fall2026_Group20_Project
 *
 * Pre-wired by Zakaria in Phase 1 Handoff.
 * Uses window.FinanceAuth.apiFetch() to call:
 *   - /api/categories/*
 *   - /api/transactions/*
 *
 * TODO (Mohamad — Phase 2):
 *   1. Submit #tx-form to POST /api/transactions (and PUT /api/transactions/<id> for edits).
 *   2. Render the live transactions table with Edit & Delete buttons.
 *   3. Update Dashboard Calculation Form #1 (Total Income, Total Expenses, Net Balance, Category Breakdown).
 *   4. Add custom category creation & deletion in #page-categories.
 */

window.TransactionsModule = (function () {
  const $ = (id) => document.getElementById(id);

  async function loadCategories() {
    try {
      const data = await window.FinanceAuth.apiFetch("/api/categories");
      const cats = data.categories || [];

      if ($("tx-category")) {
        $("tx-category").innerHTML = cats
          .map((c) => `<option value="${c.category_id}">${c.name} (${c.type})</option>`)
          .join("");
      }
      if ($("budget-category")) {
        $("budget-category").innerHTML = cats
          .filter((c) => c.type === "expense")
          .map((c) => `<option value="${c.category_id}">${c.name}</option>`)
          .join("");
      }
      if ($("cat-count")) $("cat-count").textContent = `${cats.length} loaded`;
      if ($("categories-list")) {
        $("categories-list").innerHTML = cats
          .map((c) => `
            <div class="cat-chip">
              <strong>${c.name}</strong>
              <span class="badge badge-${c.type}">${c.type}</span>
            </div>`)
          .join("");
      }
    } catch (err) {
      console.error("Failed to load categories:", err);
    }
  }

  async function loadStarterTransactions() {
    try {
      const data = await window.FinanceAuth.apiFetch("/api/transactions");
      if (data.summary && $("tx-count")) {
        $("tx-count").textContent = String((data.transactions || []).length);
      }
    } catch (err) {
      console.error("Failed to fetch /api/transactions:", err);
    }
  }

  function onViewEnter(pageName) {
    if (["dashboard", "transactions", "categories", "budgets"].includes(pageName)) {
      loadCategories();
    }
    if (["dashboard", "transactions"].includes(pageName)) {
      loadStarterTransactions();
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const txForm = $("tx-form");
    if (txForm) {
      txForm.addEventListener("submit", (e) => {
        e.preventDefault();
        window.FinanceAuth.showToast("Starter form ready — Mohamad wires POST /api/transactions in Phase 2.");
      });
    }
  });

  return { onViewEnter };
})();
