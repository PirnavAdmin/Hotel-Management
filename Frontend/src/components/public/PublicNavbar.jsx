import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Palette } from "lucide-react";
import { ACCENT_COLORS, applyAccent, getSavedAccent } from "../../utils/accentColor";
import PirnavBrandMark, { PIRNAV_BRAND } from "./PirnavBrandMark";

function ThemePicker() {
  const [activeAccent, setActiveAccent] = useState(getSavedAccent);

  useEffect(() => {
    const syncAccent = (event) => {
      setActiveAccent(event?.detail || getSavedAccent());
    };

    window.addEventListener("accent-changed", syncAccent);
    window.addEventListener("storage", syncAccent);
    return () => {
      window.removeEventListener("accent-changed", syncAccent);
      window.removeEventListener("storage", syncAccent);
    };
  }, []);

  const chooseTheme = (accent, event) => {
    applyAccent(accent.value);
    const details = event.currentTarget.closest("details");
    if (details) details.open = false;
  };

  return (
    <details className="saas-theme-picker">
      <summary className="saas-btn saas-btn-ghost saas-theme-trigger">
        <Palette size={16} aria-hidden="true" />
        <span>Theme</span>
      </summary>
      <div className="saas-theme-menu" aria-label="Choose a site theme">
        {ACCENT_COLORS.slice(0, 6).map((accent) => (
          <button
            key={accent.id}
            type="button"
            className="saas-theme-option"
            aria-pressed={activeAccent.toLowerCase() === accent.value.toLowerCase()}
            onClick={(event) => chooseTheme(accent, event)}
          >
            <span className="saas-theme-swatch" style={{ backgroundColor: accent.value }} aria-hidden="true" />
            <span>{accent.name}</span>
            {activeAccent.toLowerCase() === accent.value.toLowerCase() && (
              <span className="saas-theme-selected" aria-hidden="true">✓</span>
            )}
          </button>
        ))}
      </div>
    </details>
  );
}

export default function PublicNavbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const goToSection = (sectionId) => {
    setMobileOpen(false);
    if (location.pathname !== "/") {
      navigate(`/#${sectionId}`);
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: "smooth" });
      }, 80);
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  const goToRoute = (path) => {
    setMobileOpen(false);
    navigate(path);
  };

  return (
    <header className={`saas-navbar ${scrolled ? "is-scrolled" : ""}`}>
      <div className="saas-container saas-navbar-inner">
        <button
          type="button"
          className="saas-brand"
          onClick={() => goToRoute("/")}
          aria-label={`${PIRNAV_BRAND.name} SaaS Home`}
        >
          <PirnavBrandMark officialLogo />
        </button>

        <nav className="saas-nav-links" aria-label="Primary navigation">
          <button
            type="button"
            className={`saas-nav-link ${location.pathname === "/" ? "active" : ""}`}
            onClick={() => goToRoute("/")}
            aria-current={location.pathname === "/" ? "page" : undefined}
          >
            Home
          </button>
          <button type="button" className="saas-nav-link" onClick={() => goToSection("features")}>
            Features
          </button>
          <button type="button" className="saas-nav-link" onClick={() => goToSection("showcase")}>
            Product
          </button>
          <button
            type="button"
            className={`saas-nav-link ${location.pathname === "/pricing" ? "active" : ""}`}
            onClick={() => goToRoute("/pricing")}
          >
            Pricing
          </button>
          <button
            type="button"
            className={`saas-nav-link ${location.pathname === "/demo" ? "active" : ""}`}
            onClick={() => goToRoute("/demo")}
          >
            Book Demo
          </button>
          <button type="button" className="saas-nav-link" onClick={() => goToSection("about")}>
            About
          </button>
          <button type="button" className="saas-nav-link" onClick={() => goToSection("contact")}>
            Contact
          </button>
        </nav>

        <div className="saas-nav-actions">
          <ThemePicker />
          <button
            type="button"
            className="saas-btn saas-btn-ghost"
            onClick={() => goToRoute("/login")}
          >
            Staff Login
          </button>
          <button
            type="button"
            className="saas-btn saas-btn-primary"
            onClick={() => goToRoute("/register-restaurant")}
          >
            Register Restaurant
          </button>
        </div>

        <button
          type="button"
          className="saas-mobile-toggle"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
        >
          {mobileOpen ? "✕" : "☰"}
        </button>
      </div>

      <div className={`saas-mobile-drawer ${mobileOpen ? "open" : ""}`}>
        <button
          type="button"
          className={`saas-nav-link ${location.pathname === "/" ? "active" : ""}`}
          onClick={() => goToRoute("/")}
          aria-current={location.pathname === "/" ? "page" : undefined}
        >
          Home
        </button>
        <button type="button" className="saas-nav-link" onClick={() => goToSection("features")}>
          Features
        </button>
        <button type="button" className="saas-nav-link" onClick={() => goToSection("showcase")}>
          Product
        </button>
        <button type="button" className="saas-nav-link" onClick={() => goToRoute("/pricing")}>
          Pricing
        </button>
        <button type="button" className="saas-nav-link" onClick={() => goToRoute("/demo")}>
          Book Demo
        </button>
        <button type="button" className="saas-nav-link" onClick={() => goToSection("about")}>
          About
        </button>
        <button type="button" className="saas-nav-link" onClick={() => goToSection("contact")}>
          Contact
        </button>
        <ThemePicker />
        <button
          type="button"
          className="saas-btn saas-btn-secondary"
          onClick={() => goToRoute("/login")}
        >
          Staff Login
        </button>
        <button
          type="button"
          className="saas-btn saas-btn-primary"
          onClick={() => goToRoute("/register-restaurant")}
        >
          Register Restaurant
        </button>
      </div>
    </header>
  );
}
