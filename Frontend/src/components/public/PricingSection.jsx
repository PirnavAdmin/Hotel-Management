import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

const CUSTOM_FEATURES = [
  { id: "qr-self-service", label: "QR Self-Service Table Menu", price: 499 },
  { id: "kitchen-kot", label: "Live Kitchen KOT Display", price: 599 },
  { id: "multi-reports", label: "Centralized Invoice & Tax Reports", price: 799 },
  { id: "rbac-audit", label: "Custom RBAC & Audit Logs", price: 999 },
  { id: "priority-sla", label: "Priority Onboarding & SLA", price: 1299 },
];

const PLANS = [
  {
    name: "Single Outlet",
    price: "₹2,499",
    period: "/ month per branch",
    description: "Everything an independent restaurant or cafe needs to run floor, kitchen, and billing.",
    highlighted: false,
    ctaLabel: "Register Restaurant",
    ctaRoute: "/register-restaurant",
    features: [
      "1 Restaurant & 1 Branch",
      "Dine-In Floor POS & Takeaway",
      "Live Kitchen KOT Display",
      "QR Self-Service Table Menu",
      "GST Invoice & Thermal Print",
    ],
  },
  {
    name: "Growth Multi-Branch",
    price: "₹4,999",
    period: "/ month (up to 5 branches)",
    description: "Built for growing restaurant brands managing multiple dining rooms and kitchens.",
    highlighted: true,
    ctaLabel: "Start Onboarding",
    ctaRoute: "/register-restaurant",
    features: [
      "1 Organization, Multiple Branches",
      "Role-Based Staff & Branch Managers",
      "Branch-Scoped QR Menus (/r/:branchCode/menu)",
      "Centralized Invoice & Tax Reports",
      "Priority Onboarding & Training",
    ],
  },
  {
    name: "Enterprise Chain",
    price: "Custom",
    period: "tailored annual plan",
    description: "For hospitality groups operating multiple brands, cloud kitchens, and regional hubs.",
    highlighted: false,
    ctaLabel: "Book Enterprise Demo",
    ctaRoute: "/demo",
    features: [
      "Unlimited Restaurants & Branches",
      "Dedicated Account & Migration Support",
      "Custom Role & Approval Workflows",
      "Multi-Brand Consolidated Reporting",
      "SLA & Assisted Rollout",
    ],
  },
];

export default function PricingSection() {
  const navigate = useNavigate();
  const [branches, setBranches] = useState(1);
  const [users, setUsers] = useState(15);
  const [cycle, setCycle] = useState("monthly");
  const [selectedFeatures, setSelectedFeatures] = useState(["qr-self-service", "kitchen-kot"]);

  const basePrice = 1499;
  const extraBranchCost = Math.max(0, branches - 1) * 800;
  const extraUserCost = Math.max(0, users - 10) * 40;
  const featuresCost = CUSTOM_FEATURES.reduce(
    (sum, f) => (selectedFeatures.includes(f.id) ? sum + f.price : sum),
    0
  );
  const monthlyTotal = basePrice + extraBranchCost + extraUserCost + featuresCost;
  const finalMonthly = cycle === "annual" ? Math.round(monthlyTotal * 0.8) : monthlyTotal;
  const annualTotal = finalMonthly * 12;

  return (
    <section id="pricing" className="saas-section" aria-labelledby="pricing-heading">
      <div className="saas-container">
        <div className="saas-section-header" data-section-reveal>
          <span className="saas-eyebrow">Transparent Pricing</span>
          <h2 id="pricing-heading" className="saas-h2">
            Plans That Grow With Your Dining Rooms
          </h2>
          <p className="saas-lead">
            Start with one branch and expand to multi-branch operations whenever you are ready.
          </p>
        </div>

        <div className="saas-grid-3">
          {PLANS.map((plan, idx) => (
            <article
              key={plan.name}
              className={`saas-card saas-reveal ${plan.highlighted ? "saas-card-highlight" : ""}`}
              data-reveal
              data-motion="pricing"
              style={{ "--reveal-delay": `${idx * 90}ms` }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h3 className="saas-card-title" style={{ fontSize: 20 }}>
                  {plan.name}
                </h3>
                {plan.highlighted && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: "var(--pirnav-teal-soft, #dff4f6)",
                      color: "var(--pirnav-teal-deep, #074c59)",
                    }}
                  >
                    POPULAR
                  </span>
                )}
              </div>

              <div style={{ marginTop: 6 }}>
                <span className="saas-price">{plan.price}</span>{" "}
                <span className="saas-price-period">{plan.period}</span>
              </div>

              <p className="saas-card-text">{plan.description}</p>

              <ul className="saas-feature-list" style={{ flex: 1 }}>
                {plan.features.map((feat) => (
                  <li key={feat}>✓ {feat}</li>
                ))}
              </ul>

              <button
                type="button"
                className={`saas-btn ${plan.highlighted ? "saas-btn-primary" : "saas-btn-secondary"}`}
                onClick={() => navigate(plan.ctaRoute)}
              >
                {plan.ctaLabel}
              </button>
            </article>
          ))}
        </div>

        <div
          style={{
            marginTop: 28,
            background: "#ffffff",
            border: "1px solid rgba(15, 23, 42, 0.12)",
            borderRadius: 16,
            padding: 24,
            boxShadow: "0 10px 30px rgba(15, 23, 42, 0.05)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
            <div>
              <h3 className="saas-card-title" style={{ margin: 0, fontSize: 19 }}>
                Build Your Own Plan (Dynamic Pricing)
              </h3>
              <p className="saas-card-text" style={{ margin: "4px 0 0" }}>
                Adjust branches, staff users, billing cycle, and add-on modules to see your live price.
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="saas-price" style={{ color: "#0b7286" }}>
                ₹{finalMonthly.toLocaleString("en-IN")}
                <span className="saas-price-period"> / month</span>
              </div>
              {cycle === "annual" && (
                <div style={{ fontSize: 12, color: "#059669", fontWeight: 600 }}>
                  ₹{annualTotal.toLocaleString("en-IN")} / year (20% annual savings)
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 16, marginBottom: 16 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5, color: "#0f172a" }}>
              <span>Branches: <strong>{branches}</strong></span>
              <input
                type="range"
                min={1}
                max={25}
                value={branches}
                onChange={(e) => setBranches(Number(e.target.value))}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5, color: "#0f172a" }}>
              <span>Staff / Users: <strong>{users}</strong></span>
              <input
                type="range"
                min={5}
                max={200}
                step={5}
                value={users}
                onChange={(e) => setUsers(Number(e.target.value))}
              />
            </label>

            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5, color: "#0f172a" }}>
              <span>Billing Cycle</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className={`saas-btn ${cycle === "monthly" ? "saas-btn-primary" : "saas-btn-secondary"}`}
                  style={{ padding: "6px 12px", fontSize: 13 }}
                  onClick={() => setCycle("monthly")}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  className={`saas-btn ${cycle === "annual" ? "saas-btn-primary" : "saas-btn-secondary"}`}
                  style={{ padding: "6px 12px", fontSize: 13 }}
                  onClick={() => setCycle("annual")}
                >
                  Annual (-20%)
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
            {CUSTOM_FEATURES.map((feat) => {
              const active = selectedFeatures.includes(feat.id);
              return (
                <button
                  key={feat.id}
                  type="button"
                  className={`saas-btn ${active ? "saas-btn-primary" : "saas-btn-secondary"}`}
                  style={{ padding: "6px 12px", fontSize: 12.5 }}
                  onClick={() =>
                    setSelectedFeatures((prev) =>
                      prev.includes(feat.id) ? prev.filter((id) => id !== feat.id) : [...prev, feat.id]
                    )
                  }
                >
                  {active ? "✓ " : "+ "}
                  {feat.label} (₹{feat.price}/mo)
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="saas-btn saas-btn-primary"
            onClick={() => navigate("/register-restaurant")}
          >
            Get Started with Custom Plan
          </button>
        </div>
      </div>
    </section>
  );
}
