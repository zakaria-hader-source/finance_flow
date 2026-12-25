"use strict";

/**
 * js/budgets.js — Starter Frontend Module (Owner: Omar Mohamad-Ali Jameel Al-Jmal)
 * Project: CIS382_Fall2026_Group20_Project
 *
 * Pre-wired by Zakaria in Phase 1 Handoff.
 * Uses window.FinanceAuth.apiFetch() to call:
 *   - /api/budgets/*
 *   - /api/reports/*
 *
 * TODO (Omar — Phase 2):
 *   1. Submit #budget-form to POST /api/budgets and render Spent vs. Remaining & usage % (Calc Form #2).
 *   2. Display over-budget / >=80% alert indicators.
 *   3. Build Search/Filter controls (date range, category, type, amount) + filtered report totals in #page-reports.
 */

window.BudgetsModule = (function () {
  async function loadStarterBudgets() {
    try {
      await window.FinanceAuth.apiFetch("/api/budgets");
    } catch (err) {
      console.error("Failed to fetch /api/budgets:", err);
    }
  }

  async function loadStarterReports() {
    try {
      await window.FinanceAuth.apiFetch("/api/reports/monthly");
    } catch (err) {
      console.error("Failed to fetch /api/reports/monthly:", err);
    }
  }

  function onViewEnter(pageName) {
    if (pageName === "budgets") loadStarterBudgets();
    if (pageName === "reports") loadStarterReports();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const budgetForm = document.getElementById("budget-form");
    if (budgetForm) {
      budgetForm.addEventListener("submit", (e) => {
        e.preventDefault();
        window.FinanceAuth.showToast("Starter form ready — Omar wires POST /api/budgets in Phase 2.");
      });
    }
  });

  return { onViewEnter };
})();
