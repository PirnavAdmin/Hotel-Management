import React, { useEffect, useRef } from "react";
import DemoRequestContent from "./DemoRequestContent";

export default function DemoRequestModal({ onClose }) {
  const closeButtonRef = useRef(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const landingPage = document.querySelector(".saas-landing-root");
    const previousLandingOverflow = landingPage?.style.overflowY;
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = "hidden";
    if (landingPage) landingPage.style.overflowY = "hidden";
    closeButtonRef.current?.focus();

    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (landingPage) landingPage.style.overflowY = previousLandingOverflow;
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="saas-demo-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="saas-demo-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="demo-modal-title"
      >
        <button
          ref={closeButtonRef}
          type="button"
          className="saas-demo-modal-close"
          aria-label="Close demo request"
          onClick={onClose}
        >
          ×
        </button>
        <div className="saas-demo-modal-content">
          <DemoRequestContent />
        </div>
      </section>
    </div>
  );
}
