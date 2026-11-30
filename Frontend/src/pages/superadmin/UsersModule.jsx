import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiGetBranches,
  apiGetSuperAdminUsers,
  apiGetTenants,
  apiResetSuperAdminUserPassword,
  apiSaveSuperAdminUser,
} from "../../api/superAdminApi";
import SearchableSelect from "../../common/SearchableSelect";
import { isValidIndianPhone } from "../../utils/saasValidation";
import {
  SaConfirmDialog,
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMPTY_USER = {
  username: "",
  fullName: "",
  email: "",
  phone: "",
  role: "RestaurantAdmin",
  restaurantName: "",
  branchName: "",
  password: "",
  isActive: true,
};

function validateUserForm(form, isEditing) {
  const errors = {};
  if (!isEditing && String(form.username || "").trim().length < 2) {
    errors.username = "Username must be at least 2 characters.";
  }
  if (String(form.fullName || "").trim().length < 2) {
    errors.fullName = "Full name must be at least 2 characters.";
  }
  const email = String(form.email || "").trim();
  if (!email || !EMAIL_REGEX.test(email)) {
    errors.email = "Enter a valid email address.";
  }
  const phone = String(form.phone || "").trim();
  if (phone && !isValidIndianPhone(phone)) {
    errors.phone = "Enter a valid 10-digit Indian mobile number (optional +91).";
  }
  if (!isEditing) {
    const pwd = String(form.password || "");
    if (pwd.length < 8 || !/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) {
      errors.password = "Password must be at least 8 characters and include a letter and a number.";
    }
  }
  return errors;
}

export default function UsersModule({ focusContext = null, onClearFocus }) {
  const [state, setState] = useState({ loading: true, res: null });
  const [tenantsList, setTenantsList] = useState([]);
  const [branchesList, setBranchesList] = useState([]);
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [form, setForm] = useState(EMPTY_USER);
  const [formErrors, setFormErrors] = useState({});
  const [saveBanner, setSaveBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [resetErrors, setResetErrors] = useState({});
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetBanner, setResetBanner] = useState(null);
  const [resetBusy, setResetBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [usersRes, tenantsRes, branchesRes] = await Promise.all([
      apiGetSuperAdminUsers(),
      apiGetTenants({ status: "all" }),
      apiGetBranches({ status: "all" }),
    ]);
    setState({ loading: false, res: usersRes });
    if (tenantsRes.success) {
      const items = Array.isArray(tenantsRes.data) ? tenantsRes.data : tenantsRes.data?.items || [];
      setTenantsList(items);
    }
    if (branchesRes.success) {
      const items = Array.isArray(branchesRes.data) ? branchesRes.data : branchesRes.data?.items || [];
      setBranchesList(items);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rawRows = useMemo(() => (Array.isArray(state.res?.data) ? state.res.data : []), [state.res]);

  const rows = useMemo(
    () =>
      rawRows.filter((u) => {
        if (roleFilter !== "all") {
          const r = String(u.role || u.Role || "").toLowerCase();
          if (!r.includes(roleFilter.toLowerCase())) return false;
        }
        if (statusFilter !== "all") {
          const active = u.isActive !== false;
          if (statusFilter === "Active" && !active) return false;
          if (statusFilter === "Inactive" && active) return false;
        }
        return true;
      }),
    [rawRows, roleFilter, statusFilter]
  );

  useEffect(() => {
    const targetUserId = focusContext?.userId;
    if (!targetUserId || state.loading || rawRows.length === 0) return;
    const match = rawRows.find(
      (u) => String(u.id) === String(targetUserId) || String(u.userId) === String(targetUserId)
    );
    if (match) {
      setSelectedUser(match);
    }
    onClearFocus?.();
  }, [focusContext, state.loading, rawRows, onClearFocus]);

  const restaurantOptions = useMemo(() => {
    const map = new Map();
    tenantsList.forEach((t) => {
      const name = String(t.restaurantName || "").trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), {
          value: name,
          label: t.organizationName ? `${name} (${t.organizationName})` : name,
        });
      }
    });
    branchesList.forEach((b) => {
      const name = String(b.restaurantName || "").trim();
      if (name && name !== "Unassigned" && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { value: name, label: name });
      }
    });
    return Array.from(map.values());
  }, [tenantsList, branchesList]);

  const branchOptions = useMemo(() => {
    const selectedRest = String(form.restaurantName || "").trim().toLowerCase();
    const filtered = selectedRest
      ? branchesList.filter((b) => String(b.restaurantName || "").trim().toLowerCase() === selectedRest)
      : branchesList;
    const source = filtered.length > 0 ? filtered : branchesList;
    const seen = new Set();
    return source
      .map((b) => ({
        value: String(b.branchName || "").trim(),
        label: b.branchCode ? `${b.branchName} (${b.branchCode})` : b.branchName,
      }))
      .filter((o) => {
        if (!o.value || seen.has(o.value.toLowerCase())) return false;
        seen.add(o.value.toLowerCase());
        return true;
      });
  }, [branchesList, form.restaurantName]);

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_USER);
    setFormErrors({});
    setSaveBanner(null);
    setModalOpen(true);
  };

  const openEditModal = (u) => {
    setEditing(u);
    setForm({
      username: u.username || u.Username || "",
      fullName: u.fullName || u.name || "",
      email: u.email || "",
      phone: u.phone || u.mobile || "",
      role: u.role || "RestaurantAdmin",
      restaurantName: u.restaurantName || "",
      branchName: u.branchName || "",
      password: "",
      isActive: u.isActive !== false,
    });
    setFormErrors({});
    setSaveBanner(null);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (busy) return;
    const errors = validateUserForm(form, Boolean(editing));
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setBusy(true);
    setSaveBanner(null);
    try {
      const targetId = editing?.id || editing?.userId;
      const payload = editing
        ? {
            fullName: form.fullName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            role: form.role,
            restaurantName: form.restaurantName.trim(),
            branchName: form.branchName.trim(),
            isActive: form.isActive,
          }
        : {
            username: form.username.trim(),
            fullName: form.fullName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            role: form.role,
            restaurantName: form.restaurantName.trim(),
            branchName: form.branchName.trim(),
            password: form.password,
            isActive: form.isActive,
          };

      const res = await apiSaveSuperAdminUser(targetId, payload);
      setSaveBanner(res);
      if (res.success) {
        setModalOpen(false);
        setEditing(null);
        setForm(EMPTY_USER);
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const openResetPasswordModal = (u) => {
    setResetTarget(u);
    setNewPassword("");
    setConfirmPassword("");
    setShowNewPwd(false);
    setShowConfirmPwd(false);
    setResetErrors({});
    setResetBanner(null);
    setResetConfirmOpen(false);
  };

  const closeResetPasswordModal = () => {
    setResetTarget(null);
    setNewPassword("");
    setConfirmPassword("");
    setResetErrors({});
    setResetConfirmOpen(false);
  };

  const handleResetSubmit = (e) => {
    e.preventDefault();
    const errors = {};
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      errors.newPassword = "Password must be at least 8 characters and include a letter and a number.";
    }
    if (!confirmPassword || confirmPassword !== newPassword) {
      errors.confirmPassword = "Passwords do not match.";
    }
    if (Object.keys(errors).length > 0) {
      setResetErrors(errors);
      return;
    }
    setResetErrors({});
    setResetConfirmOpen(true);
  };

  const handleConfirmPasswordReset = async () => {
    const uid = resetTarget?.id || resetTarget?.userId || resetTarget?.username;
    if (!uid || resetBusy) return;
    setResetBusy(true);
    setResetBanner(null);
    try {
      const res = await apiResetSuperAdminUserPassword(uid, newPassword);
      setResetBanner(res);
      setResetConfirmOpen(false);
      if (res.success) {
        setNewPassword("");
        setConfirmPassword("");
        setResetTarget(null);
      }
    } finally {
      setResetBusy(false);
    }
  };

  const resolveUserRelationships = (user) => {
    const matchedBranch =
      user?.branchId !== undefined && user?.branchId !== null
        ? branchesList.find((b) => String(b.id) === String(user.branchId))
        : null;
    const matchedTenant =
      matchedBranch?.organizationId !== undefined && matchedBranch?.organizationId !== null
        ? tenantsList.find((t) => String(t.organizationId || t.id) === String(matchedBranch.organizationId))
        : null;
    return {
      organizationName: matchedTenant?.organizationName || null,
      restaurantName: matchedBranch?.restaurantName || user?.restaurantName || null,
      branchName: matchedBranch?.branchName || user?.branchName || null,
    };
  };

  const columns = [
    { key: "username", label: "Username", sortable: true, render: (u) => u.username || u.Username || "—" },
    { key: "fullName", label: "Name", sortable: true, render: (u) => u.fullName || u.name || u.FullName || "—" },
    { key: "email", label: "Email", render: (u) => u.email || u.Email || "—" },
    { key: "role", label: "Role", render: (u) => u.role || u.Role || "—" },
    {
      key: "status",
      label: "Status",
      render: (u) => <SaStatusBadge status={u.isActive === false ? "Inactive" : "Active"} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (u) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedUser(u)}>
            Details
          </button>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openEditModal(u)}>
            Edit
          </button>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openResetPasswordModal(u)}>
            Reset Password
          </button>
        </div>
      ),
    },
  ];

  const selectedRel = selectedUser ? resolveUserRelationships(selectedUser) : null;

  return (
    <div>
      <SaModuleHeader
        title="Admin & User Management"
        subtitle="Manage platform admins, restaurant owners, branch managers, and POS staff accounts (/api/v1/users)."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
              {state.loading ? "Refreshing..." : "Refresh"}
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={openCreateModal}>
              + Add Admin / User
            </button>
          </div>
        }
      />

      {saveBanner && (
        <div
          className={`sa-banner ${saveBanner.success ? "sa-banner-success" : saveBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
          role="alert"
        >
          {saveBanner.success ? "User account saved successfully." : saveBanner.error}
        </div>
      )}

      {resetBanner && (
        <div
          className={`sa-banner ${resetBanner.success ? "sa-banner-success" : resetBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
          role="alert"
        >
          {resetBanner.success ? "User password updated successfully." : resetBanner.error}
        </div>
      )}

      <SaStateBanner
        loading={state.loading}
        integrationPending={state.res?.integrationPending}
        error={state.res && !state.res.success ? state.res.error : ""}
        endpoint={state.res?.endpoint}
        onRetry={load}
      />

      <SaDataTable
        columns={columns}
        rows={rows}
        rowKey={(u) => u.id || u.userId || u.username}
        searchPlaceholder="Search admins or users..."
        filters={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select
              className="sa-select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter users by role"
            >
              <option value="all">All Roles</option>
              <option value="platformsuperadmin">Platform Super Admin</option>
              <option value="restaurantowner">Restaurant Owner</option>
              <option value="restaurantadmin">Restaurant Admin</option>
              <option value="admin">Admin</option>
              <option value="branchmanager">Branch Manager</option>
              <option value="pos">POS / Cashier</option>
              <option value="kot">Kitchen KOT</option>
            </select>
            <select
              className="sa-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter users by status"
            >
              <option value="all">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        }
      />

      <SaModal isOpen={Boolean(selectedUser)} title="User Details" onClose={() => setSelectedUser(null)}>
        {selectedUser && selectedRel && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Username:</strong> {selectedUser.username || selectedUser.Username}</div>
            <div><strong>Name:</strong> {selectedUser.fullName || selectedUser.name}</div>
            <div><strong>Email:</strong> {selectedUser.email || "—"}</div>
            <div><strong>Phone:</strong> {selectedUser.phone || selectedUser.mobile || "—"}</div>
            <div><strong>Role:</strong> {selectedUser.role || "—"}</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selectedUser.isActive === false ? "Inactive" : "Active"} /></div>
            <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 6 }}>
              <strong>Workspace Relationship</strong>
              <div><strong>Tenant / Organization:</strong> {selectedRel.organizationName || "Unavailable in user record"}</div>
              <div><strong>Restaurant / Brand:</strong> {selectedRel.restaurantName || "Unavailable in user record"}</div>
              <div><strong>Branch:</strong> {selectedRel.branchName || (selectedUser.branchId ? `Branch #${selectedUser.branchId}` : "Unavailable in user record")}</div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                onClick={() => {
                  const target = selectedUser;
                  setSelectedUser(null);
                  openResetPasswordModal(target);
                }}
              >
                Reset Password
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-primary"
                onClick={() => {
                  const target = selectedUser;
                  setSelectedUser(null);
                  openEditModal(target);
                }}
              >
                Edit User
              </button>
            </div>
          </div>
        )}
      </SaModal>

      <SaModal isOpen={modalOpen} title={editing ? "Edit Admin / User" : "Add Admin / User"} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="sa-form-grid" noValidate>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-usr-username">Username *</label>
            <input
              id="sa-usr-username"
              className="sa-input"
              required
              disabled={Boolean(editing)}
              value={form.username}
              onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
            />
            {formErrors.username && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.username}</span>}
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-usr-name">Full Name *</label>
            <input
              id="sa-usr-name"
              className="sa-input"
              required
              value={form.fullName}
              onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
            />
            {formErrors.fullName && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.fullName}</span>}
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-usr-email">Email *</label>
            <input
              id="sa-usr-email"
              type="email"
              className="sa-input"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            />
            {formErrors.email && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.email}</span>}
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-usr-phone">Phone</label>
            <input
              id="sa-usr-phone"
              type="tel"
              className="sa-input"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="e.g. +91 98765 43210"
            />
            {formErrors.phone && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.phone}</span>}
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-usr-role">Role *</label>
            <select
              id="sa-usr-role"
              className="sa-select"
              value={form.role}
              onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
            >
              <option value="RestaurantOwner">Restaurant Owner</option>
              <option value="RestaurantAdmin">Restaurant Admin</option>
              <option value="BranchManager">Branch Manager</option>
              <option value="Cashier">Cashier</option>
              <option value="Waiter">Waiter</option>
              <option value="Chef">Chef</option>
              <option value="Admin">Admin</option>
            </select>
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-usr-rest">Assigned Restaurant</label>
            {restaurantOptions.length > 0 ? (
              <SearchableSelect
                id="sa-usr-rest"
                options={restaurantOptions}
                value={form.restaurantName}
                onChange={(val) => setForm((p) => ({ ...p, restaurantName: val }))}
                placeholder="Select restaurant..."
                searchPlaceholder="Search restaurants..."
                allowCustom
                customLabel="+ Use custom restaurant"
                onCustom={(q) => setForm((p) => ({ ...p, restaurantName: q }))}
              />
            ) : (
              <input
                id="sa-usr-rest"
                className="sa-input"
                value={form.restaurantName}
                onChange={(e) => setForm((p) => ({ ...p, restaurantName: e.target.value }))}
                placeholder="Restaurant name"
              />
            )}
          </div>
          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-usr-branch">Assigned Branch</label>
            {branchOptions.length > 0 ? (
              <SearchableSelect
                id="sa-usr-branch"
                options={branchOptions}
                value={form.branchName}
                onChange={(val) => setForm((p) => ({ ...p, branchName: val }))}
                placeholder="Select branch..."
                searchPlaceholder="Search branches..."
                allowCustom
                customLabel="+ Use custom branch"
                onCustom={(q) => setForm((p) => ({ ...p, branchName: q }))}
              />
            ) : (
              <input
                id="sa-usr-branch"
                className="sa-input"
                value={form.branchName}
                onChange={(e) => setForm((p) => ({ ...p, branchName: e.target.value }))}
                placeholder="Branch name"
              />
            )}
          </div>
          {!editing && (
            <div className="sa-field sa-field-full">
              <label className="sa-label" htmlFor="sa-usr-pwd">Initial Password *</label>
              <input
                id="sa-usr-pwd"
                type="password"
                className="sa-input"
                required
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                placeholder="Min 8 chars with letter and number"
              />
              {formErrors.password && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.password}</span>}
            </div>
          )}
          <div className="sa-field sa-field-full" style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
              />
              Account Active
            </label>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>
              {busy ? "Saving..." : editing ? "Update User" : "Create User"}
            </button>
          </div>
        </form>
      </SaModal>

      <SaModal
        isOpen={Boolean(resetTarget)}
        title={`Reset Password${resetTarget ? `: ${resetTarget.username || resetTarget.fullName}` : ""}`}
        onClose={closeResetPasswordModal}
      >
        {resetTarget && (
          <form onSubmit={handleResetSubmit} style={{ display: "grid", gap: 14 }} noValidate>
            {resetBanner && !resetBanner.success && (
              <div className="sa-banner sa-banner-error" role="alert" style={{ marginBottom: 0 }}>
                {resetBanner.error}
              </div>
            )}
            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-reset-pwd">New Password *</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="sa-reset-pwd"
                  type={showNewPwd ? "text" : "password"}
                  className="sa-input"
                  style={{ flex: 1 }}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars, include letter & number"
                />
                <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setShowNewPwd((v) => !v)}>
                  {showNewPwd ? "Hide" : "Show"}
                </button>
              </div>
              {resetErrors.newPassword && <span style={{ color: "#fca5a5", fontSize: 12 }}>{resetErrors.newPassword}</span>}
            </div>
            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-reset-confirm">Confirm New Password *</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="sa-reset-confirm"
                  type={showConfirmPwd ? "text" : "password"}
                  className="sa-input"
                  style={{ flex: 1 }}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                />
                <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setShowConfirmPwd((v) => !v)}>
                  {showConfirmPwd ? "Hide" : "Show"}
                </button>
              </div>
              {resetErrors.confirmPassword && <span style={{ color: "#fca5a5", fontSize: 12 }}>{resetErrors.confirmPassword}</span>}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="sa-btn sa-btn-secondary" onClick={closeResetPasswordModal}>
                Cancel
              </button>
              <button type="submit" className="sa-btn sa-btn-primary" disabled={resetBusy}>
                {resetBusy ? "Updating..." : "Update Password"}
              </button>
            </div>
          </form>
        )}
      </SaModal>

      <SaConfirmDialog
        isOpen={resetConfirmOpen}
        title="Confirm Password Reset"
        message={`Reset the password for "${resetTarget?.username || resetTarget?.fullName}"?`}
        confirmLabel="Confirm Reset"
        danger
        busy={resetBusy}
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={handleConfirmPasswordReset}
      />
    </div>
  );
}
