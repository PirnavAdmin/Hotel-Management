import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiUrl } from "../../api/apiConfig";
import {
  apiCreateBrand,
  apiGetBranches,
  apiGetBrandById,
  apiGetBrands,
  apiGetTenants,
  apiSetBrandStatus,
  apiUpdateBrand,
  apiUploadBrandLogo,
} from "../../api/superAdminApi";
import {
  SaConfirmDialog,
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const EMPTY_BRAND_FORM = {
  brandName: "",
  brandKey: "",
  description: "",
  logoUrl: "",
  contactEmail: "",
  contactPhone: "",
  status: "Active",
  organizationId: "",
  restaurantIds: [],
};

function slugifyBrandKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 79);
}

function resolveLogoPreviewSrc(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return apiUrl(trimmed);
  return "";
}

function validateBrandForm(form) {
  const errors = {};
  const name = String(form.brandName || "").trim();
  if (name.length < 2 || name.length > 160) {
    errors.brandName = "Brand name must be between 2 and 160 characters.";
  }

  const key = String(form.brandKey || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,78}$/.test(key)) {
    errors.brandKey = "Brand key must be 2–79 lowercase letters, numbers, or hyphens.";
  }

  const desc = String(form.description || "").trim();
  if (desc.length > 500) {
    errors.description = "Description cannot exceed 500 characters.";
  }

  const logo = String(form.logoUrl || "").trim();
  if (logo) {
    const isHttp = /^https?:\/\/[^\s]+$/i.test(logo);
    const isRel = logo.startsWith("/") && !logo.startsWith("//") && !/\s/.test(logo);
    if ((!isHttp && !isRel) || logo.length > 1000) {
      errors.logoUrl = "Enter a valid http(s) image URL or relative path starting with '/'.";
    }
  }

  const email = String(form.contactEmail || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.contactEmail = "Enter a valid contact email address.";
  }

  const phone = String(form.contactPhone || "").trim();
  if (phone && !/^[+0-9()\-\s]{7,25}$/.test(phone)) {
    errors.contactPhone = "Contact phone must be 7–25 valid phone characters.";
  }

  return errors;
}

function BrandLogoThumb({ logoUrl, name, size = 34 }) {
  const [brokenUrl, setBrokenUrl] = useState("");
  const src = resolveLogoPreviewSrc(logoUrl);
  const broken = Boolean(src) && brokenUrl === src;

  if (!src || broken) {
    const initials = String(name || "B")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "B";
    return (
      <span
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          borderRadius: 8,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(11, 114, 134, 0.25)",
          border: "1px solid rgba(109, 199, 211, 0.35)",
          color: "#6dc7d3",
          fontSize: Math.max(11, Math.round(size * 0.36)),
          fontWeight: 800,
          flexShrink: 0,
        }}
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={`${name || "Brand"} logo`}
      onError={() => setBrokenUrl(src)}
      style={{
        width: size,
        height: size,
        borderRadius: 8,
        objectFit: "cover",
        border: "1px solid rgba(148, 163, 184, 0.25)",
        background: "rgba(15, 23, 42, 0.6)",
        flexShrink: 0,
      }}
    />
  );
}

export default function RestaurantsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [activeTab, setActiveTab] = useState("brands");
  const [state, setState] = useState({
    loading: true,
    brandsRes: null,
    branchesRes: null,
    tenantsRes: null,
  });
  const [orgFilter, setOrgFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Derived restaurant details modal
  const [selectedDerived, setSelectedDerived] = useState(null);

  // Brand details modal
  const [selectedBrand, setSelectedBrand] = useState(null);
  const [brandDetailState, setBrandDetailState] = useState({ loading: false, res: null });

  // Brand create/edit modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState(null);
  const [form, setForm] = useState(EMPTY_BRAND_FORM);
  const [keyManuallyEdited, setKeyManuallyEdited] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [formBanner, setFormBanner] = useState(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [previewBroken, setPreviewBroken] = useState(false);

  // Status toggle confirmation
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [actionBanner, setActionBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [brandsRes, branchesRes, tenantsRes] = await Promise.all([
      apiGetBrands({
        status: statusFilter,
        organizationId: orgFilter !== "all" ? orgFilter : undefined,
      }),
      apiGetBranches({ status: "all" }),
      apiGetTenants({ status: "all" }),
    ]);
    setState({ loading: false, brandsRes, branchesRes, tenantsRes });
  }, [statusFilter, orgFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const brands = useMemo(() => {
    if (!state.brandsRes?.success) return [];
    const d = state.brandsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.brandsRes]);

  const branches = useMemo(() => {
    if (!state.branchesRes?.success) return [];
    const d = state.branchesRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.branchesRes]);

  const tenants = useMemo(() => {
    if (!state.tenantsRes?.success) return [];
    const d = state.tenantsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.tenantsRes]);

  const tenantByOrgId = useMemo(() => {
    const map = new Map();
    tenants.forEach((t) => {
      const orgId = t.organizationId ?? t.id;
      if (orgId !== undefined && orgId !== null) {
        map.set(String(orgId), t);
      }
    });
    return map;
  }, [tenants]);

  // Derived Restaurant -> Branch hierarchy preserved from Phase 3.76
  const restaurantRows = useMemo(() => {
    const byRestId = new Map();
    const representedOrgIds = new Set();

    branches.forEach((b) => {
      if (b.restaurantId === undefined || b.restaurantId === null) return;
      const key = String(b.restaurantId);
      const orgId = b.organizationId ?? null;
      if (orgId !== null) representedOrgIds.add(String(orgId));
      const matchedTenant = orgId !== null ? tenantByOrgId.get(String(orgId)) : null;

      if (!byRestId.has(key)) {
        byRestId.set(key, {
          key: `rest-${key}`,
          restaurantId: b.restaurantId,
          restaurantName: b.restaurantName || "Unavailable",
          organizationId: orgId,
          organizationName:
            matchedTenant?.organizationName ||
            (orgId !== null ? `Organization #${orgId}` : "Unavailable"),
          tenantStatus: matchedTenant?.status || null,
          ownerEmail: matchedTenant?.ownerEmail || null,
          branches: [],
        });
      }
      byRestId.get(key).branches.push(b);
    });

    const list = Array.from(byRestId.values());

    tenants.forEach((t) => {
      const orgId = t.organizationId ?? t.id ?? null;
      if (orgId !== null && representedOrgIds.has(String(orgId))) return;
      if (!t.restaurantName) return;
      list.push({
        key: `org-${orgId ?? t.organizationName}`,
        restaurantId: null,
        restaurantName: t.restaurantName,
        organizationId: orgId,
        organizationName: t.organizationName || "Unavailable",
        tenantStatus: t.status || null,
        ownerEmail: t.ownerEmail || null,
        branches: [],
      });
    });

    return list;
  }, [branches, tenants, tenantByOrgId]);

  const availableRestaurants = useMemo(() => {
    const map = new Map();
    restaurantRows.forEach((r) => {
      if (r.restaurantId === undefined || r.restaurantId === null) return;
      const key = String(r.restaurantId);
      if (!map.has(key)) {
        map.set(key, {
          restaurantId: Number(r.restaurantId),
          restaurantName: r.restaurantName,
          organizationId: r.organizationId !== null ? Number(r.organizationId) : null,
          organizationName: r.organizationName,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      String(a.restaurantName).localeCompare(String(b.restaurantName))
    );
  }, [restaurantRows]);

  const selectableRestaurantsForForm = useMemo(() => {
    if (!form.organizationId) return availableRestaurants;
    return availableRestaurants.filter(
      (r) => r.organizationId !== null && String(r.organizationId) === String(form.organizationId)
    );
  }, [availableRestaurants, form.organizationId]);

  useEffect(() => {
    if (!focusContext || state.loading) return;
    if (focusContext.organizationId && orgFilter === "all") {
      setOrgFilter(String(focusContext.organizationId));
    }
    if (focusContext.restaurantId) {
      setActiveTab("derived");
      const match = restaurantRows.find(
        (r) => r.restaurantId !== null && String(r.restaurantId) === String(focusContext.restaurantId)
      );
      if (match) {
        setSelectedDerived(match);
      }
    }
    onClearFocus?.();
  }, [focusContext, state.loading, restaurantRows, orgFilter, onClearFocus]);

  const filteredDerivedRows = useMemo(() => {
    if (orgFilter === "all") return restaurantRows;
    return restaurantRows.filter((r) => String(r.organizationId) === String(orgFilter));
  }, [restaurantRows, orgFilter]);

  const orgOptions = useMemo(() => {
    const seen = new Set();
    return tenants
      .map((t) => ({
        id: String(t.organizationId ?? t.id),
        name: t.organizationName || `Org #${t.organizationId ?? t.id}`,
      }))
      .filter((o) => {
        if (!o.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      });
  }, [tenants]);

  const openBrandDetails = async (brand) => {
    setSelectedBrand(brand);
    setBrandDetailState({ loading: true, res: null });
    const res = await apiGetBrandById(brand.brandId ?? brand.id);
    setBrandDetailState({ loading: false, res });
    if (res.success && res.data) {
      setSelectedBrand(res.data);
    }
  };

  const openCreateBrandModal = () => {
    setEditingBrand(null);
    setForm({
      ...EMPTY_BRAND_FORM,
      organizationId: orgFilter !== "all" ? orgFilter : "",
    });
    setKeyManuallyEdited(false);
    setFormErrors({});
    setFormBanner(null);
    setPreviewBroken(false);
    setFormModalOpen(true);
  };

  const openEditBrandModal = (brand) => {
    setEditingBrand(brand);
    setForm({
      brandName: brand.brandName || "",
      brandKey: brand.brandKey || brand.slug || "",
      description: brand.description || "",
      logoUrl: brand.logoUrl || "",
      contactEmail: brand.contactEmail || "",
      contactPhone: brand.contactPhone || "",
      status: brand.status || "Active",
      organizationId:
        brand.organizationId !== null && brand.organizationId !== undefined
          ? String(brand.organizationId)
          : brand.organizationIds?.[0]
            ? String(brand.organizationIds[0])
            : "",
      restaurantIds: Array.isArray(brand.restaurantIds)
        ? brand.restaurantIds.map((id) => Number(id))
        : [],
    });
    setKeyManuallyEdited(true);
    setFormErrors({});
    setFormBanner(null);
    setPreviewBroken(false);
    setFormModalOpen(true);
  };

  const handleBrandNameChange = (value) => {
    setForm((prev) => ({
      ...prev,
      brandName: value,
      brandKey: !editingBrand && !keyManuallyEdited ? slugifyBrandKey(value) : prev.brandKey,
    }));
  };

  const handleOrgSelectionChange = (nextOrgId) => {
    setForm((prev) => {
      const allowedIds = new Set(
        availableRestaurants
          .filter((r) => !nextOrgId || String(r.organizationId) === String(nextOrgId))
          .map((r) => Number(r.restaurantId))
      );
      return {
        ...prev,
        organizationId: nextOrgId,
        restaurantIds: (prev.restaurantIds || []).filter((id) => allowedIds.has(Number(id))),
      };
    });
  };

  const toggleRestaurantAssociation = (restaurantId) => {
    const numericId = Number(restaurantId);
    setForm((prev) => {
      const current = prev.restaurantIds || [];
      const exists = current.includes(numericId);
      return {
        ...prev,
        restaurantIds: exists
          ? current.filter((id) => id !== numericId)
          : [...current, numericId],
      };
    });
  };

  const handleLogoFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || logoUploading) return;
    setLogoUploading(true);
    setFormBanner(null);
    try {
      const res = await apiUploadBrandLogo(file);
      if (res.success && res.imageUrl) {
        setPreviewBroken(false);
        setForm((prev) => ({ ...prev, logoUrl: res.imageUrl }));
        setFormErrors((prev) => ({ ...prev, logoUrl: undefined }));
      } else {
        setFormBanner({
          success: false,
          error: res.error || "Logo upload failed.",
        });
      }
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSaveBrand = async (e) => {
    e.preventDefault();
    if (busy || logoUploading) return;

    const errors = validateBrandForm(form);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setBusy(true);
    setFormBanner(null);
    setActionBanner(null);

    try {
      const parsedOrgId = form.organizationId ? Number(form.organizationId) : null;
      const payload = {
        brandName: form.brandName.trim(),
        brandKey: form.brandKey.trim().toLowerCase(),
        description: form.description.trim(),
        logoUrl: form.logoUrl.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        status: form.status,
        organizationId: parsedOrgId,
        organizationIds: parsedOrgId ? [parsedOrgId] : [],
        restaurantIds: (form.restaurantIds || []).map((id) => Number(id)),
      };

      const res = editingBrand
        ? await apiUpdateBrand(editingBrand.brandId ?? editingBrand.id, payload)
        : await apiCreateBrand(payload);

      if (res.success) {
        setFormModalOpen(false);
        setEditingBrand(null);
        setForm(EMPTY_BRAND_FORM);
        setActionBanner({
          success: true,
          message: editingBrand
            ? `Brand "${payload.brandName}" updated successfully.`
            : `Brand "${payload.brandName}" created successfully.`,
        });
        await load();
      } else {
        setFormBanner(res);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBrandStatus = async (reason) => {
    if (!confirmTarget || busy) return;
    setBusy(true);
    setActionBanner(null);
    try {
      const nextStatus = confirmTarget.status === "Active" ? "Inactive" : "Active";
      const res = await apiSetBrandStatus(confirmTarget.brandId ?? confirmTarget.id, nextStatus, reason);
      if (res.success) {
        setActionBanner({
          success: true,
          message: `Brand "${confirmTarget.brandName}" is now ${nextStatus}.`,
        });
        setConfirmTarget(null);
        await load();
      } else {
        setActionBanner(res);
        setConfirmTarget(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const brandColumns = [
    {
      key: "brandName",
      label: "Brand",
      sortable: true,
      render: (b) => (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <BrandLogoThumb logoUrl={b.logoUrl} name={b.brandName} />
          <div>
            <div style={{ fontWeight: 700 }}>{b.brandName}</div>
            <code style={{ fontSize: 11.5, color: "#94a3b8" }}>{b.brandKey}</code>
          </div>
        </div>
      ),
    },
    {
      key: "organizationName",
      label: "Tenant / Organization",
      sortable: true,
      render: (b) => b.organizationName || (b.tenantCount > 0 ? `${b.tenantCount} tenant(s)` : "Unassigned"),
    },
    {
      key: "restaurantCount",
      label: "Restaurants",
      accessor: (b) => b.restaurantCount ?? 0,
      render: (b) => `${b.restaurantCount ?? 0} linked`,
    },
    {
      key: "contactEmail",
      label: "Contact",
      render: (b) => b.contactEmail || b.contactPhone || "—",
    },
    {
      key: "status",
      label: "Status",
      render: (b) => <SaStatusBadge status={b.status || "Active"} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (b) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openBrandDetails(b)}>
            Details
          </button>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openEditBrandModal(b)}>
            Edit
          </button>
          <button
            type="button"
            className={`sa-btn ${b.status === "Active" ? "sa-btn-danger" : "sa-btn-primary"}`}
            onClick={() => setConfirmTarget(b)}
          >
            {b.status === "Active" ? "Deactivate" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  const derivedColumns = [
    { key: "restaurantName", label: "Restaurant / Brand", sortable: true },
    {
      key: "restaurantId",
      label: "Restaurant ID",
      render: (r) => (r.restaurantId !== null ? `#${r.restaurantId}` : "Unavailable"),
    },
    { key: "organizationName", label: "Organization / Tenant", sortable: true },
    {
      key: "branchCount",
      label: "Branches",
      accessor: (r) => r.branches.length,
      render: (r) => r.branches.length,
    },
    {
      key: "tenantStatus",
      label: "Tenant Status",
      render: (r) => (r.tenantStatus ? <SaStatusBadge status={r.tenantStatus} /> : "Unavailable"),
    },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedDerived(r)}>
            Details
          </button>
          {r.organizationId !== null && typeof onNavigateModule === "function" && (
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => onNavigateModule("tenants", { tenantId: r.organizationId })}
            >
              View Tenant
            </button>
          )}
        </div>
      ),
    },
  ];

  const derivedErrorRes =
    state.branchesRes && !state.branchesRes.success
      ? state.branchesRes
      : state.tenantsRes && !state.tenantsRes.success
        ? state.tenantsRes
        : null;

  const logoPreviewSrc = resolveLogoPreviewSrc(form.logoUrl);

  return (
    <div>
      <SaModuleHeader
        title="Restaurants & Multi-Brand Management"
        subtitle="Manage platform brand identities across tenants and restaurants, and inspect the live Organization → Restaurant → Branch hierarchy."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
              {state.loading ? "Refreshing..." : "Refresh"}
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={openCreateBrandModal}>
              + Create Brand
            </button>
          </div>
        }
      />

      <div className="sa-toolbar" role="tablist" aria-label="Restaurants and brands views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "brands"}
          className={`sa-btn ${activeTab === "brands" ? "sa-btn-primary" : "sa-btn-secondary"}`}
          onClick={() => setActiveTab("brands")}
        >
          Brands ({brands.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "derived"}
          className={`sa-btn ${activeTab === "derived" ? "sa-btn-primary" : "sa-btn-secondary"}`}
          onClick={() => setActiveTab("derived")}
        >
          Restaurants &amp; Branches Overview ({filteredDerivedRows.length})
        </button>
      </div>

      {actionBanner && (
        <div
          className={`sa-banner ${
            actionBanner.success
              ? "sa-banner-success"
              : actionBanner.integrationPending
                ? "sa-banner-pending"
                : "sa-banner-error"
          }`}
          role={actionBanner.success ? "status" : "alert"}
        >
          {actionBanner.success ? actionBanner.message : actionBanner.error}
        </div>
      )}

      {activeTab === "brands" ? (
        <>
          <SaStateBanner
            loading={state.loading}
            integrationPending={state.brandsRes?.integrationPending}
            error={state.brandsRes && !state.brandsRes.success ? state.brandsRes.error : ""}
            endpoint={state.brandsRes?.endpoint}
            empty={!state.loading && state.brandsRes?.success && brands.length === 0}
            emptyMessage="No brands found for the selected filters. Create a brand to get started."
            onRetry={load}
          />

          <SaDataTable
            columns={brandColumns}
            rows={brands}
            rowKey={(b) => String(b.brandId ?? b.id ?? b.brandKey)}
            searchPlaceholder="Search brand name, key, description, or contact..."
            emptyMessage="No matching brands."
            filters={
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <select
                  className="sa-select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter brands by status"
                >
                  <option value="all">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
                <select
                  className="sa-select"
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  aria-label="Filter brands by organization"
                >
                  <option value="all">All Organizations</option>
                  {orgOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            }
          />
        </>
      ) : (
        <>
          <SaStateBanner
            loading={state.loading}
            integrationPending={derivedErrorRes?.integrationPending}
            error={derivedErrorRes ? derivedErrorRes.error : ""}
            endpoint={derivedErrorRes?.endpoint}
            onRetry={load}
          />

          <SaDataTable
            columns={derivedColumns}
            rows={filteredDerivedRows}
            rowKey={(r) => r.key}
            searchPlaceholder="Search restaurant or organization..."
            filters={
              <select
                className="sa-select"
                value={orgFilter}
                onChange={(e) => setOrgFilter(e.target.value)}
                aria-label="Filter restaurants by organization"
              >
                <option value="all">All Organizations</option>
                {orgOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            }
          />
        </>
      )}

      {/* Brand Details Modal */}
      <SaModal
        isOpen={Boolean(selectedBrand)}
        title="Brand Details"
        onClose={() => {
          setSelectedBrand(null);
          setBrandDetailState({ loading: false, res: null });
        }}
        footer={
          selectedBrand && (
            <>
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                onClick={() => {
                  const target = selectedBrand;
                  setSelectedBrand(null);
                  openEditBrandModal(target);
                }}
              >
                Edit Brand
              </button>
              <button
                type="button"
                className={`sa-btn ${selectedBrand.status === "Active" ? "sa-btn-danger" : "sa-btn-primary"}`}
                onClick={() => {
                  const target = selectedBrand;
                  setSelectedBrand(null);
                  setConfirmTarget(target);
                }}
              >
                {selectedBrand.status === "Active" ? "Deactivate" : "Activate"}
              </button>
            </>
          )
        }
      >
        {selectedBrand && (
          <div style={{ display: "grid", gap: 14, fontSize: 14 }}>
            {brandDetailState.loading && (
              <div style={{ fontSize: 12.5, color: "#94a3b8" }}>Refreshing latest brand details...</div>
            )}
            {brandDetailState.res && !brandDetailState.res.success && (
              <div className="sa-banner sa-banner-error" role="alert" style={{ marginBottom: 0 }}>
                {brandDetailState.res.error}
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <BrandLogoThumb logoUrl={selectedBrand.logoUrl} name={selectedBrand.brandName} size={56} />
              <div style={{ display: "grid", gap: 4 }}>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{selectedBrand.brandName}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <code>{selectedBrand.brandKey}</code>
                  <SaStatusBadge status={selectedBrand.status || "Active"} />
                </div>
              </div>
            </div>

            <div>
              <strong>Description:</strong> {selectedBrand.description || "—"}
            </div>
            <div>
              <strong>Logo URL:</strong>{" "}
              {selectedBrand.logoUrl ? <code>{selectedBrand.logoUrl}</code> : "—"}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              <div>
                <strong>Contact Email:</strong> {selectedBrand.contactEmail || "—"}
              </div>
              <div>
                <strong>Contact Phone:</strong> {selectedBrand.contactPhone || "—"}
              </div>
              <div>
                <strong>Created:</strong>{" "}
                {selectedBrand.createdAt ? new Date(selectedBrand.createdAt).toLocaleString() : "—"}
              </div>
              <div>
                <strong>Updated:</strong>{" "}
                {selectedBrand.updatedAt ? new Date(selectedBrand.updatedAt).toLocaleString() : "—"}
              </div>
            </div>

            <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 8 }}>
              <strong>Associated Tenants ({selectedBrand.tenants?.length || 0})</strong>
              {!selectedBrand.tenants || selectedBrand.tenants.length === 0 ? (
                <div style={{ fontSize: 13, color: "#94a3b8" }}>No tenant organizations linked.</div>
              ) : (
                selectedBrand.tenants.map((t) => (
                  <div
                    key={t.organizationId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "rgba(15, 23, 42, 0.35)",
                      border: "1px solid rgba(148, 163, 184, 0.16)",
                    }}
                  >
                    <span>
                      <strong>{t.organizationName}</strong> (#{t.organizationId})
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <SaStatusBadge status={t.status || "Active"} />
                      {typeof onNavigateModule === "function" && (
                        <button
                          type="button"
                          className="sa-btn sa-btn-secondary"
                          onClick={() => {
                            setSelectedBrand(null);
                            onNavigateModule("tenants", { tenantId: t.organizationId });
                          }}
                        >
                          View Tenant
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 8 }}>
              <strong>Associated Restaurants ({selectedBrand.restaurants?.length || 0})</strong>
              {!selectedBrand.restaurants || selectedBrand.restaurants.length === 0 ? (
                <div style={{ fontSize: 13, color: "#94a3b8" }}>No restaurants linked to this brand.</div>
              ) : (
                selectedBrand.restaurants.map((r) => (
                  <div
                    key={r.restaurantId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "rgba(15, 23, 42, 0.35)",
                      border: "1px solid rgba(148, 163, 184, 0.16)",
                    }}
                  >
                    <div>
                      <strong>{r.restaurantName}</strong> (#{r.restaurantId})
                      {r.code ? ` · ${r.code}` : ""}
                      {r.organizationName ? ` · ${r.organizationName}` : ""}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <SaStatusBadge status={r.status || "Active"} />
                      {typeof onNavigateModule === "function" && (
                        <button
                          type="button"
                          className="sa-btn sa-btn-secondary"
                          onClick={() => {
                            setSelectedBrand(null);
                            onNavigateModule("branches", {
                              restaurantId: r.restaurantId,
                              organizationId: r.organizationId,
                            });
                          }}
                        >
                          View Branches
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </SaModal>

      {/* Create / Edit Brand Modal */}
      <SaModal
        isOpen={formModalOpen}
        title={editingBrand ? `Edit Brand · ${editingBrand.brandName}` : "Create Brand"}
        onClose={() => {
          if (!busy && !logoUploading) {
            setFormModalOpen(false);
            setEditingBrand(null);
          }
        }}
      >
        <form onSubmit={handleSaveBrand} className="sa-form-grid" noValidate>
          {formBanner && !formBanner.success && (
            <div
              className={`sa-banner sa-field-full ${formBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
              role="alert"
              style={{ marginBottom: 0 }}
            >
              {formBanner.error}
            </div>
          )}

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-brand-name">Brand Name *</label>
            <input
              id="sa-brand-name"
              className="sa-input"
              required
              value={form.brandName}
              onChange={(e) => handleBrandNameChange(e.target.value)}
              placeholder="e.g. Coastal Spice"
            />
            {formErrors.brandName && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.brandName}</span>}
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-brand-key">Brand Key / Slug *</label>
            <input
              id="sa-brand-key"
              className="sa-input"
              required
              value={form.brandKey}
              onChange={(e) => {
                setKeyManuallyEdited(true);
                setForm((prev) => ({ ...prev, brandKey: e.target.value.toLowerCase() }));
              }}
              placeholder="e.g. coastal-spice"
            />
            {formErrors.brandKey && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.brandKey}</span>}
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-brand-org">Primary Tenant / Organization</label>
            <select
              id="sa-brand-org"
              className="sa-select"
              value={form.organizationId}
              onChange={(e) => handleOrgSelectionChange(e.target.value)}
            >
              <option value="">No specific tenant selected</option>
              {orgOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} (#{o.id})
                </option>
              ))}
            </select>
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-brand-status">Status</label>
            <select
              id="sa-brand-status"
              className="sa-select"
              value={form.status}
              onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-brand-email">Contact Email</label>
            <input
              id="sa-brand-email"
              type="email"
              className="sa-input"
              value={form.contactEmail}
              onChange={(e) => setForm((prev) => ({ ...prev, contactEmail: e.target.value }))}
              placeholder="brand@company.com"
            />
            {formErrors.contactEmail && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.contactEmail}</span>}
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-brand-phone">Contact Phone</label>
            <input
              id="sa-brand-phone"
              type="tel"
              className="sa-input"
              value={form.contactPhone}
              onChange={(e) => setForm((prev) => ({ ...prev, contactPhone: e.target.value }))}
              placeholder="+91 98765 43210"
            />
            {formErrors.contactPhone && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.contactPhone}</span>}
          </div>

          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-brand-logo-url">Logo URL</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input
                id="sa-brand-logo-url"
                className="sa-input"
                style={{ flex: "1 1 260px" }}
                value={form.logoUrl}
                onChange={(e) => {
                  setPreviewBroken(false);
                  setForm((prev) => ({ ...prev, logoUrl: e.target.value }));
                }}
                placeholder="https://... or /uploads/brand-logo.png"
              />
              <label className="sa-btn sa-btn-secondary" style={{ cursor: logoUploading ? "not-allowed" : "pointer" }}>
                {logoUploading ? "Uploading..." : "Upload Logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileUpload}
                  disabled={logoUploading}
                  style={{ display: "none" }}
                />
              </label>
            </div>
            {formErrors.logoUrl && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.logoUrl}</span>}
            {form.logoUrl.trim() && (
              <div
                style={{
                  marginTop: 8,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "8px 12px",
                  borderRadius: 10,
                  border: "1px solid rgba(148,163,184,0.22)",
                  background: "rgba(15, 23, 42, 0.25)",
                }}
              >
                {logoPreviewSrc && !previewBroken ? (
                  <img
                    src={logoPreviewSrc}
                    alt="Brand logo preview"
                    onError={() => setPreviewBroken(true)}
                    style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 8 }}
                  />
                ) : (
                  <span style={{ fontSize: 12.5, color: "#fbbf24" }}>
                    Unable to load preview for this URL.
                  </span>
                )}
                <span style={{ fontSize: 12.5, color: "#94a3b8", wordBreak: "break-all" }}>
                  Preview: <code>{form.logoUrl.trim()}</code>
                </span>
              </div>
            )}
          </div>

          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-brand-desc">Description</label>
            <textarea
              id="sa-brand-desc"
              className="sa-textarea"
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Brand positioning, cuisine identity, or multi-outlet notes..."
            />
            {formErrors.description && <span style={{ color: "#fca5a5", fontSize: 12 }}>{formErrors.description}</span>}
          </div>

          <div className="sa-field sa-field-full">
            <span className="sa-label">
              Associated Restaurants ({(form.restaurantIds || []).length} selected)
            </span>
            {selectableRestaurantsForForm.length === 0 ? (
              <div style={{ fontSize: 13, color: "#94a3b8" }}>
                {form.organizationId
                  ? "No active restaurants found for the selected organization."
                  : "No active restaurants available yet."}
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 8,
                  maxHeight: 160,
                  overflowY: "auto",
                  padding: 10,
                  borderRadius: 10,
                  border: "1px solid rgba(148, 163, 184, 0.22)",
                }}
              >
                {selectableRestaurantsForForm.map((r) => {
                  const checked = (form.restaurantIds || []).includes(r.restaurantId);
                  return (
                    <label
                      key={r.restaurantId}
                      style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRestaurantAssociation(r.restaurantId)}
                      />
                      <span>
                        <strong>{r.restaurantName}</strong>{" "}
                        <span style={{ color: "#94a3b8" }}>({r.organizationName})</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className="sa-field sa-field-full"
            style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10 }}
          >
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={busy || logoUploading}
              onClick={() => {
                setFormModalOpen(false);
                setEditingBrand(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || logoUploading}>
              {busy ? "Saving..." : editingBrand ? "Update Brand" : "Create Brand"}
            </button>
          </div>
        </form>
      </SaModal>

      {/* Activate / Deactivate Brand Confirmation */}
      <SaConfirmDialog
        isOpen={Boolean(confirmTarget)}
        title={confirmTarget?.status === "Active" ? "Deactivate Brand" : "Activate Brand"}
        message={
          confirmTarget
            ? `Are you sure you want to mark "${confirmTarget.brandName}" (${confirmTarget.brandKey}) as ${
                confirmTarget.status === "Active" ? "Inactive" : "Active"
              }?`
            : ""
        }
        confirmLabel={confirmTarget?.status === "Active" ? "Deactivate Brand" : "Activate Brand"}
        danger={confirmTarget?.status === "Active"}
        busy={busy}
        onCancel={() => {
          if (!busy) setConfirmTarget(null);
        }}
        onConfirm={handleConfirmBrandStatus}
      />

      {/* Derived Restaurant Details Modal (Preserved) */}
      <SaModal isOpen={Boolean(selectedDerived)} title="Restaurant / Brand Details" onClose={() => setSelectedDerived(null)}>
        {selectedDerived && (
          <div style={{ display: "grid", gap: 12, fontSize: 14 }}>
            <div><strong>Restaurant / Brand:</strong> {selectedDerived.restaurantName}</div>
            <div>
              <strong>Restaurant ID:</strong>{" "}
              {selectedDerived.restaurantId !== null ? `#${selectedDerived.restaurantId}` : "Unavailable"}
            </div>
            <div>
              <strong>Organization / Tenant:</strong> {selectedDerived.organizationName}{" "}
              {selectedDerived.organizationId !== null ? `(#${selectedDerived.organizationId})` : ""}
            </div>
            <div>
              <strong>Owner Email:</strong>{" "}
              {selectedDerived.ownerEmail && selectedDerived.ownerEmail !== "—" ? selectedDerived.ownerEmail : "Unavailable"}
            </div>
            <div>
              <strong>Tenant Status:</strong>{" "}
              {selectedDerived.tenantStatus ? <SaStatusBadge status={selectedDerived.tenantStatus} /> : "Unavailable"}
            </div>

            <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 8 }}>
              <strong>Associated Branches ({selectedDerived.branches.length})</strong>
              {selectedDerived.branches.length === 0 ? (
                <div style={{ fontSize: 13, color: "#94a3b8" }}>No branches linked by restaurantId in branch records.</div>
              ) : (
                selectedDerived.branches.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "rgba(15, 23, 42, 0.45)",
                      border: "1px solid rgba(148, 163, 184, 0.14)",
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <strong>{b.branchName}</strong> <code>({b.branchCode})</code>
                      {b.city ? ` · ${b.city}` : ""}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <SaStatusBadge status={b.isActive === false ? "Inactive" : b.status || "Active"} />
                      {typeof onNavigateModule === "function" && (
                        <button
                          type="button"
                          className="sa-btn sa-btn-secondary"
                          onClick={() => {
                            setSelectedDerived(null);
                            onNavigateModule("branches", { branchId: b.id });
                          }}
                        >
                          View Branch
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </SaModal>
    </div>
  );
}
