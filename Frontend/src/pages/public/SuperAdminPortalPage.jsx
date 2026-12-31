import React, { Suspense, lazy, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Moon, Sun } from "lucide-react";
import "../../styles/superAdmin.css";
import { ErrorBoundary } from "../../common/ErrorBoundary";
import PirnavBrandMark, { PIRNAV_BRAND } from "../../components/public/PirnavBrandMark";
import { loginUser, logoutUser } from "../../utils/auth";
import { isAllowedForRoute } from "../../utils/authSecurity";

const DashboardModule = lazy(() => import("../superadmin/DashboardModule"));
const TenantsModule = lazy(() => import("../superadmin/TenantsModule"));
const RestaurantsModule = lazy(() => import("../superadmin/RestaurantsModule"));
const RegistrationsModule = lazy(() => import("../superadmin/RegistrationsModule"));
const DemoRequestsModule = lazy(() => import("../superadmin/DemoRequestsModule"));
const UsersModule = lazy(() => import("../superadmin/UsersModule"));
const BranchesModule = lazy(() => import("../superadmin/BranchesModule"));
const RolesModule = lazy(() => import("../superadmin/RolesModule"));
const SubscriptionsModule = lazy(() => import("../superadmin/SubscriptionsModule"));
const BillingModule = lazy(() => import("../superadmin/BillingModule"));
const AuditLogsModule = lazy(() => import("../superadmin/AuditLogsModule"));
const SecurityModule = lazy(() => import("../superadmin/SecurityModule"));
const NotificationsModule = lazy(() => import("../superadmin/NotificationsModule"));
const SystemHealthModule = lazy(() => import("../superadmin/SystemHealthModule"));
const SupportModule = lazy(() => import("../superadmin/SupportModule"));
const SettingsModule = lazy(() => import("../superadmin/SettingsModule"));

const SA_THEME_STORAGE_KEY = "pirnav-super-admin-theme";
const readSuperAdminTheme = () => {
  try {
    return window.localStorage.getItem(SA_THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};

const NAV_ITEMS = [
  { id: "dashboard", label: "Platform Dashboard", path: "/super-admin/dashboard" },
  { id: "tenants", label: "Tenants", path: "/super-admin/tenants" },
  { id: "restaurants", label: "Restaurants & Brands", path: "/super-admin/restaurants" },
  { id: "registrations", label: "Registrations", path: "/super-admin/registrations" },
  { id: "demo-requests", label: "Demo Requests", path: "/super-admin/demo-requests" },
  { id: "users", label: "Admins & Users", path: "/super-admin/users" },
  { id: "branches", label: "Branches", path: "/super-admin/branches" },
  { id: "roles", label: "Roles & Permissions", path: "/super-admin/roles" },
  { id: "subscriptions", label: "Subscriptions", path: "/super-admin/subscriptions" },
  { id: "billing", label: "SaaS Billing", path: "/super-admin/billing" },
  { id: "audit-logs", label: "Audit Logs", path: "/super-admin/audit-logs" },
  { id: "security", label: "Security & Access", path: "/super-admin/security" },
  { id: "notifications", label: "Notifications & Alerts", path: "/super-admin/notifications" },
  { id: "system-health", label: "System Health", path: "/super-admin/system-health" },
  { id: "support", label: "Support", path: "/super-admin/support" },
  { id: "settings", label: "Platform Settings", path: "/super-admin/settings" },
];

function resolveSectionFromPath(pathname) {
  const clean = String(pathname || "").replace(/\/+$/, "").toLowerCase();
  if (clean === "/super-admin" || clean === "/super-admin/dashboard") return "dashboard";
  const seg = clean.replace("/super-admin/", "");
  return NAV_ITEMS.some((n) => n.id === seg) ? seg : "dashboard";
}

function FlowingWavesCanvas() {
  const canvasRef = React.useRef(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let t = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const waves = [
      { amp: 28, freq: 0.0045, speed: 0.018, yRatio: 0.34, color: "rgba(34, 211, 238, 0.26)", dotColor: "#22d3ee", nodes: true },
      { amp: 36, freq: 0.0034, speed: 0.014, yRatio: 0.52, color: "rgba(59, 130, 246, 0.24)", dotColor: "#3b82f6", nodes: true },
      { amp: 24, freq: 0.0054, speed: 0.022, yRatio: 0.68, color: "rgba(139, 92, 246, 0.22)", dotColor: "#8b5cf6", nodes: true },
    ];

    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      waves.forEach((wave, wi) => {
        ctx.beginPath();
        const baseY = h * wave.yRatio;
        for (let x = 0; x <= w; x += 6) {
          const y = baseY + Math.sin(x * wave.freq - t * wave.speed + wi * 1.4) * wave.amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = wave.color;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        if (wave.nodes) {
          const offset = (t * (1.2 + wi * 0.35)) % 220;
          for (let x = offset; x < w; x += 220) {
            const y = baseY + Math.sin(x * wave.freq - t * wave.speed + wi * 1.4) * wave.amp;
            ctx.beginPath();
            ctx.arc(x, y, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = wave.dotColor;
            ctx.shadowColor = wave.dotColor;
            ctx.shadowBlur = 12;
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        }
      });

      t += 1;
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 0,
      }}
    />
  );
}

export default function SuperAdminPortalPage({ session, onLogout, onLoginSuccess }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [moduleFocus, setModuleFocus] = useState(null);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null); // { token, useRecovery, code }
  const [superAdminTheme, setSuperAdminTheme] = useState(readSuperAdminTheme);

  const activeSection = resolveSectionFromPath(location.pathname);
  const isSuperAdmin = isAllowedForRoute(session, "/super-admin");

  useEffect(() => {
    try {
      window.localStorage.setItem(SA_THEME_STORAGE_KEY, superAdminTheme);
    } catch {
      // Keep the in-memory theme usable if storage is unavailable.
    }
  }, [superAdminTheme]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  const go = (path) => {
    setSidebarOpen(false);
    setModuleFocus(null);
    navigate(path);
  };

  const handleNavigateModule = (moduleId, context = null) => {
    const target = NAV_ITEMS.find((item) => item.id === moduleId);
    if (!target) return;
    setSidebarOpen(false);
    setModuleFocus(context ? { moduleId, context } : null);
    navigate(target.path);
  };

  const renderModule = () => {
    const clearFocus = () => setModuleFocus(null);
    switch (activeSection) {
      case "tenants":
        return (
          <TenantsModule
            focusContext={moduleFocus?.moduleId === "tenants" ? moduleFocus.context : null}
            onClearFocus={clearFocus}
            onNavigateModule={handleNavigateModule}
          />
        );
      case "restaurants":
        return (
          <RestaurantsModule
            focusContext={moduleFocus?.moduleId === "restaurants" ? moduleFocus.context : null}
            onClearFocus={clearFocus}
            onNavigateModule={handleNavigateModule}
          />
        );
      case "registrations":
        return (
          <RegistrationsModule
            focusContext={moduleFocus?.moduleId === "registrations" ? moduleFocus.context : null}
            onClearFocus={clearFocus}
            onNavigateModule={handleNavigateModule}
          />
        );
      case "demo-requests":
        return <DemoRequestsModule />;
      case "users":
        return (
          <UsersModule
            focusContext={moduleFocus?.moduleId === "users" ? moduleFocus.context : null}
            onClearFocus={clearFocus}
          />
        );
      case "branches":
        return (
          <BranchesModule
            focusContext={moduleFocus?.moduleId === "branches" ? moduleFocus.context : null}
            onClearFocus={clearFocus}
            onNavigateModule={handleNavigateModule}
          />
        );
      case "roles":
        return <RolesModule />;
      case "subscriptions":
        return (
          <SubscriptionsModule
            focusContext={moduleFocus?.moduleId === "subscriptions" ? moduleFocus.context : null}
            onClearFocus={clearFocus}
            onNavigateModule={handleNavigateModule}
          />
        );
      case "billing":
        return (
          <BillingModule
            focusContext={moduleFocus?.moduleId === "billing" ? moduleFocus.context : null}
            onClearFocus={clearFocus}
          />
        );
      case "audit-logs":
        return <AuditLogsModule />;
      case "security":
        return <SecurityModule onNavigateModule={handleNavigateModule} />;
      case "notifications":
        return <NotificationsModule onNavigateModule={handleNavigateModule} />;
      case "system-health":
        return <SystemHealthModule onNavigateModule={handleNavigateModule} />;
      case "support":
        return <SupportModule />;
      case "settings":
        return <SettingsModule />;
      case "dashboard":
      default:
        return <DashboardModule onNavigateModule={handleNavigateModule} />;
    }
  };

  const handleSuperAdminLogin = async (e) => {
    e.preventDefault();
    if (loginBusy) return;
    const cleanUser = loginUsername.trim();

    if (mfaChallenge) {
      const code = String(mfaChallenge.code || "").trim();
      if (!code) {
        setLoginError(
          mfaChallenge.useRecovery
            ? "Please enter one of your recovery codes."
            : "Please enter the 6-digit code from your authenticator app."
        );
        return;
      }
      setLoginBusy(true);
      setLoginError("");
      try {
        const res = await verifyMfaLogin({
          mfaChallengeToken: mfaChallenge.token,
          otpCode: mfaChallenge.useRecovery ? "" : code,
          recoveryCode: mfaChallenge.useRecovery ? code : "",
          loginIdentifier: cleanUser,
          expectedRole: "PlatformSuperAdmin",
        });
        if (!res.success) {
          setLoginError(res.error || "Invalid verification code.");
          if (res.isLockedOut) {
            setMfaChallenge(null);
            setLoginPassword("");
          }
          return;
        }
        if (!isAllowedForRoute(res.session, "/super-admin")) {
          logoutUser();
          setMfaChallenge(null);
          setLoginError("Access denied. This account does not have PlatformSuperAdmin privileges.");
          return;
        }
        setMfaChallenge(null);
        setLoginPassword("");
        onLoginSuccess?.(res.session, res.session?.rawRole || "PlatformSuperAdmin");
      } finally {
        setLoginBusy(false);
      }
      return;
    }

    if (!cleanUser || !loginPassword) {
      setLoginError("Please enter your Super Admin username/email and password.");
      return;
    }
    setLoginBusy(true);
    setLoginError("");
    try {
      const res = await loginUser(cleanUser, loginPassword, "PlatformSuperAdmin");
      if (res.requiresMfa && res.mfaChallengeToken) {
        setMfaChallenge({
          token: res.mfaChallengeToken,
          useRecovery: false,
          code: "",
        });
        return;
      }
      if (!res.success) {
        setLoginError(res.error || "Invalid Super Admin credentials.");
        return;
      }
      if (!isAllowedForRoute(res.session, "/super-admin")) {
        logoutUser();
        setLoginError("Access denied. This account does not have PlatformSuperAdmin privileges.");
        return;
      }
      setLoginPassword("");
      onLoginSuccess?.(res.session, res.session?.rawRole || "PlatformSuperAdmin");
    } finally {
      setLoginBusy(false);
    }
  };

  if (!session || !isSuperAdmin) {
    return (
      <div
        className="sa-shell sa-login-shell pirnav-superadmin-auth"
        data-sa-theme={superAdminTheme}
        style={{
          position: "relative",
          overflowX: "hidden",
          minHeight: "100vh",
          background: "linear-gradient(135deg, #050a18 0%, #091128 55%, #0f1535 100%)",
          color: "#f8fafc",
        }}
      >
        <style>{`
          .pirnav-superadmin-auth .pirnav-sa-login-card {
            background: rgba(8, 15, 32, 0.88) !important;
            border: 1px solid rgba(56, 189, 248, 0.35) !important;
            color: #f8fafc !important;
            backdrop-filter: blur(22px) !important;
            -webkit-backdrop-filter: blur(22px) !important;
            width: 100%;
            max-width: 440px;
            justify-self: center;
            display: grid;
            gap: 18px;
            padding: 32px;
            border-radius: 18px;
          }
          .pirnav-superadmin-auth .pirnav-sa-login-card h1,
          .pirnav-superadmin-auth .pirnav-sa-login-card h2,
          .pirnav-superadmin-auth .pirnav-sa-login-card label,
          .pirnav-superadmin-auth .sa-login-console-badge {
            color: #ffffff !important;
          }
          .pirnav-superadmin-auth .pirnav-sa-login-card p {
            color: #cbd5e1 !important;
          }
          .pirnav-superadmin-auth .pirnav-sa-login-card button[type="button"] {
            color: #f8fafc !important;
            border-color: rgba(100, 116, 139, 0.8) !important;
            background: rgba(15, 23, 42, 0.55) !important;
          }
          .pirnav-superadmin-auth .pirnav-sa-login-card input {
            background: #060c1a !important;
            color: #f8fafc !important;
            border: 1px solid rgba(100, 116, 139, 0.7) !important;
          }
          .pirnav-superadmin-auth .pirnav-sa-login-card input::placeholder {
            color: #64748b !important;
          }
          .pirnav-superadmin-auth .pirnav-sa-login-card button[type="submit"] {
            background: linear-gradient(90deg, #22d3ee 0%, #3b82f6 50%, #8b5cf6 100%) !important;
            color: #ffffff !important;
            border: none !important;
          }
        `}</style>
        <FlowingWavesCanvas />
        <div
          className="sa-login-layout"
          style={{
            position: "relative",
            zIndex: 1,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            alignItems: "center",
            gap: "clamp(24px, 4vw, 56px)",
            maxWidth: 1180,
            margin: "0 auto",
            padding: "clamp(24px, 4vw, 48px) clamp(16px, 3vw, 32px)",
            minHeight: "100vh",
          }}
        >
          <aside
            aria-hidden="true"
            style={{
              display: "grid",
              gap: 22,
              background: "transparent",
              border: "none",
              boxShadow: "none",
              padding: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 700, letterSpacing: "0.14em", color: "#cbd5e1" }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#22d3ee", boxShadow: "0 0 10px #22d3ee" }} />
                PLATFORM OPERATIONS
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999, background: "rgba(16, 185, 129, 0.14)", border: "1px solid rgba(52, 211, 153, 0.35)", color: "#6ee7b7", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em" }}>
                • LIVE • SECURE
              </span>
            </div>

            <div style={{ display: "grid", gap: 4 }}>
              <h2 style={{ margin: 0, fontSize: "clamp(2.25rem, 4.5vw, 3.25rem)", fontWeight: 800, lineHeight: 1.08, background: "linear-gradient(90deg, #67e8f9 0%, #f8fafc 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                One console.
              </h2>
              <div style={{ fontSize: "clamp(2.25rem, 4.5vw, 3.25rem)", fontWeight: 800, lineHeight: 1.08, color: "#ffffff" }}>
                Every workspace.
              </div>
            </div>

            <div style={{ display: "grid", gap: 14, maxWidth: 460 }}>
              <div style={{ padding: "14px 16px", borderRadius: 14, backgroundColor: "rgba(10, 18, 38, 0.85)", backdropFilter: "blur(14px)", border: "1px solid rgba(34, 211, 238, 0.28)", display: "flex", alignItems: "center", gap: 12, maxWidth: 320 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#22d3ee" }}>01</span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>Organizations</div>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>Active Tenant Stream</div>
                </div>
              </div>
              <div style={{ padding: "14px 16px", borderRadius: 14, backgroundColor: "rgba(10, 18, 38, 0.85)", backdropFilter: "blur(14px)", border: "1px solid rgba(59, 130, 246, 0.28)", display: "flex", alignItems: "center", gap: 12, maxWidth: 320, marginLeft: "auto" }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#60a5fa" }}>02</span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>Subscriptions</div>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>Real-time Billing Flows</div>
                </div>
              </div>
              <div style={{ padding: "14px 16px", borderRadius: 14, backgroundColor: "rgba(10, 18, 38, 0.85)", backdropFilter: "blur(14px)", border: "1px solid rgba(139, 92, 246, 0.28)", display: "flex", alignItems: "center", gap: 12, maxWidth: 320, marginLeft: "28px" }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: "#a78bfa" }}>03</span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>Access</div>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>Global RBAC &amp; Security Pulse</div>
                </div>
              </div>
            </div>
          </aside>
          <section
            className="pirnav-sa-login-card"
            style={{
              position: "relative",
              backdropFilter: "blur(22px)",
              WebkitBackdropFilter: "blur(22px)",
              backgroundColor: "rgba(8, 15, 32, 0.88)",
              border: "1px solid rgba(34, 211, 238, 0.32)",
              borderRadius: 18,
              boxShadow: "0 24px 60px rgba(2, 6, 23, 0.65)",
              color: "#f8fafc",
            }}
          >
            <span aria-hidden="true" style={{ position: "absolute", top: 16, right: 16, width: 8, height: 8, borderRadius: "50%", background: "#22d3ee", boxShadow: "0 0 12px #22d3ee" }} />
          <div className="sa-login-console-brand">
            <PirnavBrandMark compact badgeClassName="sa-brand-badge" />
            <span className="sa-login-console-badge">
              {PIRNAV_BRAND.name} <span aria-hidden="true">•</span> Super Admin Console
            </span>
          </div>

          <div style={{ textAlign: "center", display: "grid", gap: 6 }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
              {!session ? "Super Admin Sign In" : "Access Denied"}
            </h1>
            <p style={{ margin: 0, fontSize: 13.5, color: "#94a3b8", lineHeight: 1.55 }}>
              {!session
                ? "Sign in with your PlatformSuperAdmin credentials to access the SaaS Control Panel."
                : `Your current role (${session?.rawRole || session?.role || "Staff"}) does not have PlatformSuperAdmin privileges.`}
            </p>
          </div>

          {!session ? (
            <form onSubmit={handleSuperAdminLogin} style={{ display: "grid", gap: 14 }}>
              {loginError && (
                <div className="sa-banner sa-banner-error" role="alert" style={{ marginBottom: 0 }}>
                  {loginError}
                </div>
              )}

              {mfaChallenge ? (
                <>
                  <div className="sa-banner sa-banner-info" style={{ fontSize: 12.5 }}>
                    Two-factor authentication is enabled for <strong>@{loginUsername.trim()}</strong>.
                  </div>
                  <div className="sa-field">
                    <label className="sa-label" htmlFor="sa-login-mfa-code">
                      {mfaChallenge.useRecovery ? "Backup Recovery Code" : "6-Digit Authenticator Code"}
                    </label>
                    <input
                      id="sa-login-mfa-code"
                      className="sa-input"
                      type="text"
                      inputMode={mfaChallenge.useRecovery ? "text" : "numeric"}
                      autoComplete="one-time-code"
                      required
                      value={mfaChallenge.code}
                      onChange={(e) =>
                        setMfaChallenge((prev) => ({ ...prev, code: e.target.value }))
                      }
                      placeholder={mfaChallenge.useRecovery ? "XXXX-XXXX" : "123456"}
                    />
                  </div>
                  <button type="submit" className="sa-btn sa-btn-primary sa-login-submit" disabled={loginBusy} aria-busy={loginBusy} style={{ width: "100%" }}>
                    {loginBusy && <span className="sa-login-spinner" aria-hidden="true" />}
                    {loginBusy ? "Verifying..." : "Verify & Sign In"}
                  </button>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="sa-btn sa-btn-secondary"
                      style={{ flex: 1 }}
                      disabled={loginBusy}
                      onClick={() => {
                        setLoginError("");
                        setMfaChallenge((prev) => ({
                          ...prev,
                          useRecovery: !prev.useRecovery,
                          code: "",
                        }));
                      }}
                    >
                      {mfaChallenge.useRecovery ? "Use Authenticator App" : "Use Recovery Code"}
                    </button>
                    <button
                      type="button"
                      className="sa-btn sa-btn-secondary"
                      disabled={loginBusy}
                      onClick={() => {
                        setMfaChallenge(null);
                        setLoginError("");
                      }}
                    >
                      Back
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="sa-field">
                    <label className="sa-label" htmlFor="sa-login-username">
                      Super Admin Username or Email
                    </label>
                    <input
                      id="sa-login-username"
                      className="sa-input"
                      type="text"
                      autoComplete="username"
                      required
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      placeholder="superadmin"
                    />
                  </div>

                  <div className="sa-field">
                    <label className="sa-label" htmlFor="sa-login-password">
                      Password
                    </label>
                    <div className="sa-login-password-wrap">
                      <input
                        id="sa-login-password"
                        className="sa-input sa-login-password-input"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter Super Admin password"
                      />
                      <button
                        type="button"
                        className="sa-btn sa-btn-secondary sa-login-password-toggle"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  <button type="submit" className="sa-btn sa-btn-primary sa-login-submit" disabled={loginBusy} aria-busy={loginBusy} style={{ width: "100%" }}>
                    {loginBusy && <span className="sa-login-spinner" aria-hidden="true" />}
                    {loginBusy ? "Signing In..." : "Sign In to Super Admin"}
                  </button>
                </>
              )}

              <button type="button" className="sa-btn sa-btn-secondary" onClick={() => go("/")} style={{ width: "100%" }}>
                Public SaaS Home
              </button>
            </form>
          ) : (
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 4 }}>
              {onLogout && (
                <button type="button" className="sa-btn sa-btn-danger" onClick={onLogout}>
                  Sign Out &amp; Switch Account
                </button>
              )}
              <button type="button" className="sa-btn sa-btn-secondary" onClick={() => go("/")}>
                Public SaaS Home
              </button>
            </div>
          )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="sa-shell" data-sa-theme={superAdminTheme}>
      {sidebarOpen && (
        <div
          role="presentation"
          onClick={() => setSidebarOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 45,
            background: "rgba(2, 6, 23, 0.65)",
          }}
        />
      )}
      <aside className={`sa-sidebar ${sidebarOpen ? "open" : ""}`} aria-label="Super Admin sidebar">
        <div className="sa-brand">
          <PirnavBrandMark badgeClassName="sa-brand-badge" />
          <span>{PIRNAV_BRAND.name} Super Admin</span>
        </div>

        <nav className="sa-nav" aria-label="Super Admin modules" tabIndex={0}>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`sa-nav-btn ${activeSection === item.id ? "active" : ""}`}
              onClick={() => go(item.path)}
              aria-current={activeSection === item.id ? "page" : undefined}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div style={{ display: "grid", gap: 8, paddingTop: 10, borderTop: "1px solid rgba(148,163,184,0.14)" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => go("/")}>
            Public SaaS Home
          </button>
          {onLogout && session && (
            <button type="button" className="sa-btn sa-btn-danger" onClick={onLogout}>
              Sign Out
            </button>
          )}
        </div>
      </aside>

      <div className="sa-main-wrap">
        <header className="sa-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              className="sa-mobile-menu-btn"
              aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((p) => !p)}
            >
              {sidebarOpen ? "✕" : "☰"}
            </button>
            <span style={{ fontWeight: 700, fontSize: 14, color: "var(--sa-header)" }}>
              {PIRNAV_BRAND.company} · Platform Control Panel
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div className="sa-theme-switch" role="group" aria-label="Super Admin color theme">
              <button type="button" className={`sa-theme-option ${superAdminTheme === "light" ? "selected" : ""}`} aria-pressed={superAdminTheme === "light"} onClick={() => setSuperAdminTheme("light")}>
                <Sun size={15} aria-hidden="true" /><span>Light</span>
              </button>
              <button type="button" className={`sa-theme-option ${superAdminTheme === "dark" ? "selected" : ""}`} aria-pressed={superAdminTheme === "dark"} onClick={() => setSuperAdminTheme("dark")}>
                <Moon size={15} aria-hidden="true" /><span>Dark</span>
              </button>
            </div>
            <span className={`sa-badge ${isSuperAdmin ? "sa-badge-active" : "sa-badge-pending"}`}>
              {isSuperAdmin
                ? `Signed in: ${session?.rawRole || session?.role}`
                : "Backend PlatformSuperAdmin Claim Required"}
            </span>
            {!session && (
              <button type="button" className="sa-btn sa-btn-primary" onClick={() => go("/login")}>
                Staff Login
              </button>
            )}
          </div>
        </header>

        <div className="sa-content">
          {!isSuperAdmin && (
            <div className="sa-banner sa-banner-pending" role="status">
              <strong>Access Notice:</strong> Full platform mutations require an authenticated{" "}
              <code>PlatformSuperAdmin</code> backend JWT claim. Read-only UI shells are shown
              without fabricated data.
            </div>
          )}

          <ErrorBoundary>
            <Suspense
              fallback={
                <div className="sa-card" aria-busy="true">
                  <div className="sa-skeleton" style={{ width: "60%", marginBottom: 10 }} />
                  <div className="sa-skeleton" style={{ width: "100%" }} />
                </div>
              }
            >
              <div key={activeSection} className="sa-module-enter">
                {renderModule()}
              </div>
            </Suspense>
          </ErrorBoundary>
        </div>
      </div>
    </div>
  );
}
