"use strict";

/**
 * js/auth.js — Login, Register & Route Guards (Owner: Zakaria Khaled Mohammad Hader)
 * Project: CIS382_Fall2026_Group20_Project (Finance Flow — Milestone 3)
 *
 * Exposes window.FinanceAuth for Mohamad (js/transactions.js) and Omar (js/budgets.js):
 *   - getUser()                -> returns currently logged-in user object or null
 *   - apiFetch(url, options)   -> fetch() wrapper with JSON headers & auto-logout on HTTP 401
 *   - navigateTo(pageName)     -> guarded client-side route navigation
 *   - showToast(message)       -> displays temporary feedback toast
 */

(function () {
  const PROTECTED_PAGES = ["dashboard", "transactions", "categories", "budgets", "reports", "profile", "admin"];
  const PAGE_TITLES = {
    dashboard: "Dashboard",
    transactions: "Transactions",
    categories: "Categories",
    budgets: "Budgets",
    reports: "Reports & Search",
    profile: "Profile & Security",
    admin: "Admin Panel",
  };
  const THEME_KEY = "financeflow.theme.v1";

  let currentUser = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function showToast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }

  function setGuardNotice(message) {
    const el = $("guard-notice");
    if (!el) return;
    el.textContent = message || "";
    el.classList.toggle("hidden", !message);
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const icon = theme === "light" ? "☾" : "☀";
    if ($("theme-toggle")) $("theme-toggle").textContent = icon;
    if ($("auth-theme-toggle")) $("auth-theme-toggle").textContent = icon;
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
    applyTheme(next);
  }

  /**
   * Shared API helper for all team modules (Zakaria, Mohamad, Omar).
   * Automatically sends session cookies and redirects to Login if server returns 401.
   */
  async function apiFetch(url, options = {}) {
    const config = {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    };

    const res = await fetch(url, config);
    let data = {};
    try { data = await res.json(); } catch (_) {}

    if (res.status === 401 && !url.startsWith("/api/auth/")) {
      currentUser = null;
      enforceRouteGuard("Your session expired. Please sign in again.");
      throw new Error(data.error || "Authentication required.");
    }

    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  /**
   * Route Guard:
   * - If NOT authenticated, blocks all protected pages and forces #login view.
   * - If authenticated, shows requested protected page and triggers module loaders.
   */
  function enforceRouteGuard(reasonMessage = "") {
    const requested = (location.hash || "").replace("#", "").toLowerCase();

    if (!currentUser) {
      $("auth-view").classList.remove("hidden");
      $("app-view").classList.add("hidden");

      if (reasonMessage) {
        setGuardNotice(reasonMessage);
      } else if (PROTECTED_PAGES.includes(requested)) {
        setGuardNotice(`Please sign in to access "${PAGE_TITLES[requested] || requested}".`);
      } else {
        setGuardNotice("");
      }

      if (requested !== "register") {
        switchAuthTab("login");
        if (location.hash !== "#login") history.replaceState(null, "", "#login");
      } else {
        switchAuthTab("register");
      }
      return false;
    }

    // Authenticated — unlock workspace
    setGuardNotice("");
    $("auth-view").classList.add("hidden");
    $("app-view").classList.remove("hidden");

    $("user-name").textContent = currentUser.full_name;
    $("user-email").textContent = currentUser.email;
    $("user-avatar").textContent = (currentUser.full_name || "U").charAt(0).toUpperCase();
    if ($("nav-admin-link")) {
      $("nav-admin-link").classList.toggle("hidden", currentUser.role !== "admin");
    }
    $("today-label").textContent = new Date().toLocaleDateString("en-US", {
      weekday: "long", month: "long", day: "numeric", year: "numeric",
    });

    const target = PROTECTED_PAGES.includes(requested) ? requested : "dashboard";
    showProtectedPage(target);
    return true;
  }

  function showProtectedPage(pageName) {
    if (!currentUser) {
      enforceRouteGuard("Please sign in first.");
      return;
    }
    if (!PROTECTED_PAGES.includes(pageName)) pageName = "dashboard";
    if (pageName === "admin" && currentUser.role !== "admin") {
      showToast("Administrator access required.");
      pageName = "dashboard";
    }

    PROTECTED_PAGES.forEach((p) => {
      const section = $(`page-${p}`);
      if (section) section.classList.toggle("hidden", p !== pageName);
    });

    document.querySelectorAll(".sidebar .nav-link").forEach((link) => {
      link.classList.toggle("active", link.dataset.page === pageName);
    });

    $("page-title").textContent = PAGE_TITLES[pageName] || "Dashboard";
    if (location.hash !== `#${pageName}`) {
      history.replaceState(null, "", `#${pageName}`);
    }

    // Notify Mohamad's, Omar's, and Admin/Profile modules when their views become active
    if (window.TransactionsModule && typeof window.TransactionsModule.onViewEnter === "function") {
      window.TransactionsModule.onViewEnter(pageName);
    }
    if (window.BudgetsModule && typeof window.BudgetsModule.onViewEnter === "function") {
      window.BudgetsModule.onViewEnter(pageName);
    }
    if (window.AdminProfileModule && typeof window.AdminProfileModule.onViewEnter === "function") {
      window.AdminProfileModule.onViewEnter(pageName);
    }
  }

  function switchAuthTab(mode) {
    const isReg = mode === "register";
    $("tab-login").classList.toggle("active", !isReg);
    $("tab-login").setAttribute("aria-selected", String(!isReg));
    $("tab-register").classList.toggle("active", isReg);
    $("tab-register").setAttribute("aria-selected", String(isReg));
    $("login-form").classList.toggle("hidden", isReg);
    $("register-form").classList.toggle("hidden", !isReg);
    $("login-error").textContent = "";
    $("register-error").textContent = "";
  }

  async function restoreSession() {
    try {
      const res = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        currentUser = data.user || null;
      } else {
        currentUser = null;
      }
    } catch (_) {
      currentUser = null;
    }
    enforceRouteGuard();
  }

  async function handleLogin(e) {
    e.preventDefault();
    const email = $("login-email").value.trim();
    const password = $("login-password").value;
    $("login-error").textContent = "";

    if (!email || !password) {
      $("login-error").textContent = "Please enter your email and password.";
      return;
    }

    $("login-submit").disabled = true;
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      currentUser = data.user;
      $("login-form").reset();
      history.replaceState(null, "", "#dashboard");
      enforceRouteGuard();
      showToast(`Welcome back, ${currentUser.full_name}!`);
    } catch (err) {
      $("login-error").textContent = err.message;
    } finally {
      $("login-submit").disabled = false;
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    const full_name = $("reg-name").value.trim();
    const email = $("reg-email").value.trim();
    const phone = $("reg-phone").value.trim();
    const password = $("reg-password").value;
    const confirm = $("reg-confirm").value;
    $("register-error").textContent = "";

    if (!full_name || !email || !email.includes("@")) {
      $("register-error").textContent = "Please enter your full name and a valid email.";
      return;
    }
    if (password.length < 6) {
      $("register-error").textContent = "Password must be at least 6 characters.";
      return;
    }
    if (password !== confirm) {
      $("register-error").textContent = "Passwords do not match.";
      return;
    }

    $("register-submit").disabled = true;
    try {
      const data = await apiFetch("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ full_name, email, phone, password }),
      });
      currentUser = data.user;
      $("register-form").reset();
      history.replaceState(null, "", "#dashboard");
      enforceRouteGuard();
      showToast(`Account created! Welcome, ${currentUser.full_name}.`);
    } catch (err) {
      $("register-error").textContent = err.message;
    } finally {
      $("register-submit").disabled = false;
    }
  }

  async function handleLogout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (_) {}
    currentUser = null;
    history.replaceState(null, "", "#login");
    enforceRouteGuard();
    showToast("You have signed out.");
  }

  function initAuth() {
    let savedTheme = "dark";
    try { savedTheme = localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark"; } catch (_) {}
    applyTheme(savedTheme);

    $("theme-toggle").addEventListener("click", toggleTheme);
    $("auth-theme-toggle").addEventListener("click", toggleTheme);

    $("tab-login").addEventListener("click", () => {
      history.replaceState(null, "", "#login");
      switchAuthTab("login");
    });
    $("tab-register").addEventListener("click", () => {
      history.replaceState(null, "", "#register");
      switchAuthTab("register");
    });

    $("login-form").addEventListener("submit", handleLogin);
    $("register-form").addEventListener("submit", handleRegister);
    $("logout-btn").addEventListener("click", handleLogout);

    $("quick-add-btn").addEventListener("click", () => {
      showProtectedPage("transactions");
      if ($("tx-desc")) $("tx-desc").focus();
    });

    document.addEventListener("click", (e) => {
      const nav = e.target.closest("[data-page]");
      if (!nav) return;
      e.preventDefault();
      showProtectedPage(nav.dataset.page);
    });

    window.addEventListener("hashchange", () => enforceRouteGuard());

    restoreSession();
  }

  window.FinanceAuth = {
    getUser: () => currentUser,
    setUser: (user) => {
      currentUser = user;
      if (user) {
        $("user-name").textContent = user.full_name;
        $("user-email").textContent = user.email;
        $("user-avatar").textContent = (user.full_name || "U").charAt(0).toUpperCase();
      }
    },
    apiFetch,
    navigateTo: showProtectedPage,
    showToast,
  };

  document.addEventListener("DOMContentLoaded", initAuth);
})();
