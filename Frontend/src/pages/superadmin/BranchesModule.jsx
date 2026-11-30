import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiGetBranches,
  apiGetSuperAdminUsers,
  apiGetTenants,
  apiSaveBranch,
} from "../../api/superAdminApi";
import SearchableSelect from "../../common/SearchableSelect";
import { isValidIndianPhone } from "../../utils/saasValidation";
import {
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const EMPTY_BRANCH = {
  branchName: "",
  branchCode: "",
  restaurantId: null,
  restaurantName: "",
  city: "",
  address: "",
  phone: "",
  isActive: true,
};

function validateBranchForm(form) {
  const errors = {};
  if (String(form.branchName || "").trim().length < 2) {
    errors.branchName = "Branch name must be at least 2 characters.";
  }
  if (String(form.branchCode || "").trim().length < 2) {
    errors.branchCode = "Branch code must be at least 2 characters (e.g. blr-indiranagar).";
  }
  if (!String(form.restaurantName || "").trim() && !form.restaurantId) {
    errors.restaurantName = "Restaurant association is required.";
  }
  if (String(form.city || "").trim().length < 2) {
    errors.city = "City is required.";
  }
  if (String(form.address || "").trim().length < 5) {
    errors.address = "Address must be at least 5 characters.";
  }
  const phone = String(form.phone || "").trim();
  if (phone && !isValidIndianPhone(phone)) {
    errors.phone = "Enter a valid 10-digit Indian mobile number (optional +91).";
  }
  return errors;
}

export default function BranchesModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [state, setState] = useState({ loading: true, res: null });
  const [tenantsList, setTenantsList] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [copiedQr, setCopiedQr] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_BRANCH);
  const [formErrors, setFormErrors] = useState({});
  const [saveBanner, setSaveBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [branchesRes, tenantsRes, usersRes] = await Promise.all([
      apiGetBranches({ status: statusFilter }),
      apiGetTenants({ status: "all" }),
      apiGetSuperAdminUsers(),
    ]);
    setState({ loading: false, res: branchesRes });
    if (tenantsRes.success) {
      const items = Array.isArray(tenantsRes.data) ? tenantsRes.data : tenantsRes.data?.items || [];
      setTenantsList(items);
    }
    if (usersRes.success && Array.isArray(usersRes.data)) {
      setUsersList(usersRes.data);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(
    () =>
      Array.isArray(state.res?.data)
        ? state.res.data
        : Array.isArray(state.res?.data?.items)
          ? state.res.data.items
          : [],
    [state.res]
  );

  useEffect(() => {
    const targetBranchId = focusContext?.branchId;
    const targetRestId = focusContext?.restaurantId;
    if ((!targetBranchId && !targetRestId) || state.loading || rows.length === 0) return;
    const match = rows.find((b) =>
      targetBranchId
        ? String(b.id) === String(targetBranchId)
        : String(b.restaurantId) === String(targetRestId)
    );
    if (match) {
      setSelected(match);
    }
    onClearFocus?.();
  }, [focusContext, state.loading, rows, onClearFocus]);

  const restaurantOptions = useMemo(() => {
    const map = new Map();
    rows.forEach((b) => {
      const name = String(b.restaurantName || "").trim();
      if (name && name !== "Unassigned" && !map.has(name.toLowerCase())) {
        const tenant = tenantsList.find(
          (t) => b.organizationId && String(t.organizationId || t.id) === String(b.organizationId)
        );
        map.set(name.toLowerCase(), {
          value: name,
          restaurantId: b.restaurantId || null,
          label: tenant?.organizationName ? `${name} (${tenant.organizationName})` : name,
        });
      }
    });
    tenantsList.forEach((t) => {
      const name = String(t.restaurantName || "").trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), {
          value: name,
          restaurantId: null,
          label: t.organizationName ? `${name} (${t.organizationName})` : name,
        });
      }
    });
    return Array.from(map.values());
  }, [rows, tenantsList]);

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_BRANCH);
    setFormErrors({});
    setSaveBanner(null);
    setModalOpen(true);
  };

  const openEditModal = (b) => {
    setEditing(b);
    setForm({
      ...EMPTY_BRANCH,
      ...b,
      restaurantId: b.restaurantId || null,
      restaurantName: b.restaurantName === "Unassigned" ? "" : b.restaurantName || "",
      phone: b.phone || "",
    });
    setFormErrors({});
    setSaveBanner(null);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (busy) return;
    const errors = validateBranchForm(form);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setBusy(true);
    setSaveBanner(null);
    try {
      const matchedOpt = restaurantOptions.find(
        (o) => o.value.toLowerCase() === String(form.restaurantName || "").trim().toLowerCase()
      );
      const payload = {
        branchName: form.branchName.trim(),
        branchCode: form.branchCode.trim(),
        restaurantId: form.restaurantId || matchedOpt?.restaurantId || undefined,
        restaurantName: form.restaurantName.trim(),
        city: form.city.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        isActive: form.isActive,
      };
      const res = await apiSaveBranch(editing?.id, payload);
      setSaveBanner(res);
      if (res.success) {
        setModalOpen(false);
        setEditing(null);
        setForm(EMPTY_BRANCH);
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const resolveBranchRelationships = (branch) => {
    const tenant =
      branch?.organizationId !== undefined && branch?.organizationId !== null
        ? tenantsList.find((t) => String(t.organizationId || t.id) === String(branch.organizationId))
        : null;
    const assignedUsers = usersList.filter(
      (u) =>
        (u.branchId && String(u.branchId) === String(branch.id)) ||
        (u.branchName && String(u.branchName).toLowerCase() === String(branch.branchName || "").toLowerCase())
    );
    return {
      organizationName: tenant?.organizationName || null,
      assignedUsers,
    };
  };

  const copyQrUrl = async (branchCode) => {
    const path = `/r/${branchCode}/menu`;
    const fullUrl = typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedQr(true);
      setTimeout(() => setCopiedQr(false), 2000);
    } catch {
      setCopiedQr(false);
    }
  };

  const columns = [
    { key: "branchName", label: "Branch Name", sortable: true },
    { key: "branchCode", label: "Branch Code", sortable: true },
    { key: "restaurantName", label: "Restaurant", sortable: true },
    { key: "city", label: "City", sortable: true },
    {
      key: "status",
      label: "Status",
      render: (b) => <SaStatusBadge status={b.isActive === false ? "Inactive" : b.status || "Active"} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (b) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => {
              setCopiedQr(false);
              setSelected(b);
            }}
          >
            Details
          </button>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openEditModal(b)}>
            Edit
          </button>
        </div>
      ),
    },
  ];

  const selectedRel = selected ? resolveBranchRelationships(selected) : null;

  return (
    <div>
      <SaModuleHeader
        title="Branch Management"
        subtitle="Directory of restaurant branches, QR menu branch codes (/r/:branchCode/menu), and activation state."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
              {state.loading ? "Refreshing..." : "Refresh"}
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={openCreateModal}>
              + Add Branch
            </button>
          </div>
        }
      />

      {saveBanner && (
        <div
          className={`sa-banner ${saveBanner.success ? "sa-banner-success" : saveBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
          role="alert"
        >
          {saveBanner.success ? "Branch saved successfully." : saveBanner.error}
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
        searchPlaceholder="Search branches, codes, or cities..."
        filters={
          <select
            className="sa-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter branches by status"
          >
            <option value="all">All Branches</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        }
      />

      <SaModal isOpen={Boolean(selected)} title="Branch Details" onClose={() => setSelected(null)}>
        {selected && selectedRel && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Branch:</strong> {selected.branchName} ({selected.branchCode})</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selected.isActive === false ? "Inactive" : selected.status || "Active"} /></div>
            <div><strong>City &amp; Address:</strong> {selected.city} — {selected.address}</div>
            <div><strong>Phone:</strong> {selected.phone || "—"}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong>QR Menu URL:</strong> <code>/r/{selected.branchCode}/menu</code>
              {selected.branchCode && (
                <button type="button" className="sa-btn sa-btn-secondary" onClick={() => copyQrUrl(selected.branchCode)}>
                  {copiedQr ? "Copied" : "Copy URL"}
                </button>
              )}
            </div>

            <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 6 }}>
              <strong>Tenant &amp; User Hierarchy</strong>
              <div><strong>Tenant / Organization:</strong> {selectedRel.organizationName || (selected.organizationId ? `Organization #${selected.organizationId}` : "Unavailable")}</div>
              <div><strong>Restaurant / Brand:</strong> {selected.restaurantName || "Unavailable"}</div>
              <div>
                <strong>Assigned Users:</strong>{" "}
                {selectedRel.assignedUsers.length > 0
                  ? selectedRel.assignedUsers.map((u) => `${u.fullName || u.username} (${u.role})`).join(", ")
                  : "No directly linked users found in user records"}
              </div>
              {typeof onNavigateModule === "function" && (selected.restaurantId || selected.organizationId) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                  {selected.restaurantId && (
                    <button
                      type="button"
                      className="sa-btn sa-btn-secondary"
                      onClick={() => {
                        setSelected(null);
                        onNavigateModule("restaurants", {
                          restaurantId: selected.restaurantId,
                          organizationId: selected.organizationId,
                        });
                      }}
                    >
                      View Parent Restaurant
                    </button>
                  )}
                  {selected.organizationId && (
                    <button
                      type="button"
                      className="sa-btn sa-btn-secondary"
                      onClick={() => {
                        setSelected(null);
                        onNavigateModule("tenants", { tenantId: selected.organizationId });
                      }}
                    >
                      View Tenant
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </SaModal>

      <SaModal isOpen={modalOpen} title={editing ? "Edit Branch" : "Add Branch"} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="sa-form-grid" noValidate>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-br-name">Branch Name *</label>
            <input
              id="sa-br-name"
              className="sa-input"
              required
              value={form.branchName}
              onChange={(e) => setForm((p) => ({ ...p, branchName: e.target.value }))}
            />
            {formErrors.branchName && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.branchName}</span>}
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-br-code">Branch Code *</label>
            <input
              id="sa-br-code"
              className="sa-input"
              required
              value={form.branchCode}
              onChange={(e) => setForm((p) => ({ ...p, branchCode: e.target.value }))}
              placeholder="e.g. blr-indiranagar"
            />
            {formErrors.branchCode && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.branchCode}</span>}
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-br-rest">Restaurant Association *</label>
            {restaurantOptions.length > 0 ? (
              <SearchableSelect
                id="sa-br-rest"
                options={restaurantOptions}
                value={form.restaurantName}
                onChange={(val) => {
                  const matched = restaurantOptions.find((o) => o.value === val);
                  setForm((p) => ({
                    ...p,
                    restaurantName: val,
                    restaurantId: matched?.restaurantId || null,
                  }));
                }}
                placeholder="Select restaurant..."
                searchPlaceholder="Search restaurants..."
                allowCustom
                customLabel="+ Use custom restaurant"
                onCustom={(q) => setForm((p) => ({ ...p, restaurantName: q, restaurantId: null }))}
              />
            ) : (
              <input
                id="sa-br-rest"
                className="sa-input"
                required
                value={form.restaurantName}
                onChange={(e) => setForm((p) => ({ ...p, restaurantName: e.target.value, restaurantId: null }))}
              />
            )}
            {formErrors.restaurantName && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.restaurantName}</span>}
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-br-city">City *</label>
            <input
              id="sa-br-city"
              className="sa-input"
              required
              value={form.city}
              onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
            />
            {formErrors.city && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.city}</span>}
          </div>
          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-br-phone">Phone</label>
            <input
              id="sa-br-phone"
              type="tel"
              className="sa-input"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="e.g. +91 98765 43210"
            />
            {formErrors.phone && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.phone}</span>}
          </div>
          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-br-addr">Address *</label>
            <textarea
              id="sa-br-addr"
              className="sa-textarea"
              required
              value={form.address}
              onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
            />
            {formErrors.address && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.address}</span>}
          </div>
          <div className="sa-field sa-field-full" style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
              />
              Branch Active
            </label>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>
              {busy ? "Saving..." : editing ? "Update Branch" : "Create Branch"}
            </button>
          </div>
        </form>
      </SaModal>
    </div>
  );
}
