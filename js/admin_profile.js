"use strict";

/**
 * js/admin_profile.js — Profile & Security (FR-12) + Admin Panel (FR-02, FR-14)
 * Project: CIS382_Fall2026_Group20_Project (Finance Flow — Milestone 4 Final Release)
 */

window.AdminProfileModule = (function () {
  const $ = (id) => document.getElementById(id);
  const api = (url, opts) => window.FinanceAuth.apiFetch(url, opts);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

  let usersCache = [];

  /* ---------- Profile & Password (FR-12) ---------- */
  function populateProfile() {
    const user = window.FinanceAuth.getUser();
    if (!user) return;
    if ($("prof-name")) $("prof-name").value = user.full_name || "";
    if ($("prof-email")) $("prof-email").value = user.email || "";
    if ($("prof-phone")) $("prof-phone").value = user.phone || "";
    if ($("prof-created")) $("prof-created").value = user.created_at || "";
    if ($("profile-role-badge")) {
      $("profile-role-badge").textContent = user.role === "admin" ? "Administrator" : "Standard User";
    }
    if ($("profile-error")) $("profile-error").textContent = "";
    if ($("password-error")) $("password-error").textContent = "";
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    $("profile-error").textContent = "";
    const full_name = $("prof-name").value.trim();
    const email = $("prof-email").value.trim();
    const phone = $("prof-phone").value.trim();

    if (!full_name || !email.includes("@")) {
      $("profile-error").textContent = "Please provide a valid full name and email.";
      return;
    }

    $("profile-submit").disabled = true;
    try {
      const data = await api("/api/auth/profile", {
        method: "PUT",
        body: JSON.stringify({ full_name, email, phone }),
      });
      window.FinanceAuth.setUser(data.user);
      populateProfile();
      window.FinanceAuth.showToast("Profile updated in SQL.");
    } catch (err) {
      $("profile-error").textContent = err.message;
    } finally {
      $("profile-submit").disabled = false;
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    $("password-error").textContent = "";
    const current_password = $("pwd-current").value;
    const new_password = $("pwd-new").value;
    const confirm = $("pwd-confirm").value;

    if (!current_password || new_password.length < 6) {
      $("password-error").textContent = "Enter current password and a new password (min 6 chars).";
      return;
    }
    if (new_password !== confirm) {
      $("password-error").textContent = "New passwords do not match.";
      return;
    }

    $("password-submit").disabled = true;
    try {
      await api("/api/auth/password", {
        method: "PUT",
        body: JSON.stringify({ current_password, new_password }),
      });
      $("password-form").reset();
      window.FinanceAuth.showToast("Password updated securely.");
    } catch (err) {
      $("password-error").textContent = err.message;
    } finally {
      $("password-submit").disabled = false;
    }
  }

  /* ---------- Admin Panel (FR-02, FR-14) ---------- */
  async function loadAdminData() {
    const me = window.FinanceAuth.getUser();
    if (!me || me.role !== "admin") return;

    try {
      const [statsRes, usersRes, catsRes] = await Promise.all([
        api("/api/admin/stats"),
        api("/api/admin/users"),
        api("/api/admin/categories"),
      ]);

      const st = statsRes.stats || {};
      $("admin-stat-users").textContent = String(st.total_users ?? 0);
      $("admin-stat-tx").textContent = String(st.total_transactions ?? 0);
      $("admin-stat-cats").textContent = String(st.default_categories ?? 0);
      $("admin-stat-alerts").textContent = String(st.unread_alerts ?? 0);

      usersCache = usersRes.users || [];
      $("admin-users-tbody").innerHTML = usersCache.map((u) => `
        <tr>
          <td>#${u.user_id}</td>
          <td><strong>${esc(u.full_name)}</strong></td>
          <td>${esc(u.email)}</td>
          <td><span class="badge ${u.role === "admin" ? "badge-income" : "badge-expense"}">${esc(u.role)}</span></td>
          <td style="text-align:right;white-space:nowrap">
            <button type="button" class="link-btn" data-admin-edit="${u.user_id}">Edit</button>
            ${u.user_id !== me.user_id ? `<button type="button" class="link-btn" style="color:var(--red)" data-admin-del="${u.user_id}">Delete</button>` : ""}
          </td>
        </tr>
      `).join("");

      const cats = catsRes.categories || [];
      $("admin-cats-grid").innerHTML = cats.map((c) => `
        <div class="cat-chip">
          <strong>${esc(c.name)}</strong>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="badge badge-${esc(c.type)}">${esc(c.type)}</span>
            <button type="button" class="link-btn" style="color:var(--red)" data-admin-cat-del="${c.category_id}" title="Delete default category">×</button>
          </div>
        </div>
      `).join("");
    } catch (err) {
      window.FinanceAuth.showToast(err.message);
    }
  }

  function resetAdminUserForm() {
    $("admin-user-form").reset();
    $("admin-edit-uid").value = "";
    $("admin-user-title").textContent = "Manage User Accounts (FR-02)";
    $("admin-u-submit").textContent = "Add User";
    $("admin-u-cancel").classList.add("hidden");
    $("admin-user-error").textContent = "";
  }

  async function handleAdminUserSubmit(e) {
    e.preventDefault();
    $("admin-user-error").textContent = "";
    const editId = $("admin-edit-uid").value;
    const payload = {
      full_name: $("admin-u-name").value.trim(),
      email: $("admin-u-email").value.trim(),
      role: $("admin-u-role").value,
    };
    const pwd = $("admin-u-pwd").value;
    if (!editId) payload.password = pwd || "demo1234";

    try {
      await api(editId ? `/api/admin/users/${editId}` : "/api/admin/users", {
        method: editId ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      resetAdminUserForm();
      await loadAdminData();
      window.FinanceAuth.showToast(editId ? "User updated." : "User account added.");
    } catch (err) {
      $("admin-user-error").textContent = err.message;
    }
  }

  async function handleAdminCatSubmit(e) {
    e.preventDefault();
    $("admin-cat-error").textContent = "";
    const name = $("admin-c-name").value.trim();
    const type = $("admin-c-type").value;
    if (!name) {
      $("admin-cat-error").textContent = "Enter a category name.";
      return;
    }
    try {
      await api("/api/admin/categories", {
        method: "POST",
        body: JSON.stringify({ name, type }),
      });
      $("admin-cat-form").reset();
      await loadAdminData();
      window.FinanceAuth.showToast(`Default category "${name}" added.`);
    } catch (err) {
      $("admin-cat-error").textContent = err.message;
    }
  }

  function onViewEnter(pageName) {
    if (pageName === "profile") populateProfile();
    if (pageName === "admin") loadAdminData();
  }

  document.addEventListener("DOMContentLoaded", () => {
    if ($("profile-form")) $("profile-form").addEventListener("submit", handleProfileSubmit);
    if ($("password-form")) $("password-form").addEventListener("submit", handlePasswordSubmit);
    if ($("admin-user-form")) $("admin-user-form").addEventListener("submit", handleAdminUserSubmit);
    if ($("admin-u-cancel")) $("admin-u-cancel").addEventListener("click", resetAdminUserForm);
    if ($("admin-cat-form")) $("admin-cat-form").addEventListener("submit", handleAdminCatSubmit);

    if ($("admin-users-tbody")) {
      $("admin-users-tbody").addEventListener("click", async (e) => {
        const editId = e.target.dataset.adminEdit;
        const delId = e.target.dataset.adminDel;
        if (editId) {
          const u = usersCache.find((x) => String(x.user_id) === editId);
          if (!u) return;
          $("admin-edit-uid").value = String(u.user_id);
          $("admin-u-name").value = u.full_name;
          $("admin-u-email").value = u.email;
          $("admin-u-role").value = u.role;
          $("admin-u-pwd").value = "";
          $("admin-user-title").textContent = `Edit User #${u.user_id}`;
          $("admin-u-submit").textContent = "Save User";
          $("admin-u-cancel").classList.remove("hidden");
        } else if (delId) {
          try {
            await api(`/api/admin/users/${delId}`, { method: "DELETE" });
            await loadAdminData();
            window.FinanceAuth.showToast("User account deleted.");
          } catch (err) {
            window.FinanceAuth.showToast(err.message);
          }
        }
      });
    }

    if ($("admin-cats-grid")) {
      $("admin-cats-grid").addEventListener("click", async (e) => {
        const delId = e.target.dataset.adminCatDel;
        if (!delId) return;
        try {
          await api(`/api/admin/categories/${delId}`, { method: "DELETE" });
          await loadAdminData();
          window.FinanceAuth.showToast("Default category deleted.");
        } catch (err) {
          $("admin-cat-error").textContent = err.message;
          window.FinanceAuth.showToast(err.message);
        }
      });
    }
  });

  return { onViewEnter };
})();
