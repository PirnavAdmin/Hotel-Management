import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import "../../styles/publicSaas.css";
import PublicNavbar from "../../components/public/PublicNavbar";
import HeroSection from "../../components/public/HeroSection";
import FeaturesSection from "../../components/public/FeaturesSection";
import ProductShowcase from "../../components/public/ProductShowcase";
import HowItWorksSection from "../../components/public/HowItWorksSection";
import PricingSection from "../../components/public/PricingSection";
import AboutSection from "../../components/public/AboutSection";
import ContactSection from "../../components/public/ContactSection";
import PublicFooter from "../../components/public/PublicFooter";
import DemoRequestModal from "../../components/public/DemoRequestModal";
import { hasDemoFormActivity } from "../../utils/demoRequestSession";

export default function PublicLandingPage() {
  const rootRef = useRef(null);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [autoDemoHandled, setAutoDemoHandled] = useState(false);
  const location = useLocation();

  const closeDemoModal = useCallback(() => {
    setDemoModalOpen(false);
    setAutoDemoHandled(true);
  }, []);

  useEffect(() => {
    if (location.pathname !== "/" || autoDemoHandled || hasDemoFormActivity()) return undefined;

    const timerId = window.setTimeout(() => {
      setAutoDemoHandled(true);
      setDemoModalOpen(true);
    }, 60_000);

    return () => window.clearTimeout(timerId);
  }, [autoDemoHandled, location.pathname]);

  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.replace(/^#/, "");
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [location.hash]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const targets = Array.from(root.querySelectorAll("[data-reveal], [data-section-reveal]"));
    if (!targets.length) return undefined;

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      targets.forEach((el) => el.classList.add("is-revealed"));
      return undefined;
    }

    root.classList.add("saas-motion-ready");

    if (typeof IntersectionObserver === "undefined") {
      targets.forEach((el) => el.classList.add("is-revealed"));
      return () => root.classList.remove("saas-motion-ready");
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -32px 0px" }
    );

    targets.forEach((el) => {
      const bounds = el.getBoundingClientRect();
      if (bounds.top < window.innerHeight && bounds.bottom > 0) {
        el.classList.add("is-revealed");
      } else {
        observer.observe(el);
      }
    });
    return () => {
      observer.disconnect();
      root.classList.remove("saas-motion-ready");
    };
  }, []);

  return (
    <div ref={rootRef} className="saas-page saas-landing-root">
      <PublicNavbar />
      <main>
        <HeroSection />
        <FeaturesSection />
        <ProductShowcase />
        <HowItWorksSection />
        <PricingSection />
        <AboutSection />
        <ContactSection />
      </main>
      <PublicFooter />
      {demoModalOpen && <DemoRequestModal onClose={closeDemoModal} />}
    </div>
  );
}
