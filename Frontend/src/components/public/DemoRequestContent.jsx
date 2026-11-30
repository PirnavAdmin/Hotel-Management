import React from "react";
import DemoRequestForm from "./DemoRequestForm";

export default function DemoRequestContent() {
  return (
    <div className="saas-demo-content">
      <div className="saas-section-header saas-demo-heading">
        <h1 id="demo-modal-title" className="saas-h1 saas-demo-title">
          Book a Personalized Restaurant Demo
        </h1>
        <p className="saas-lead">
          See how Dine-In POS, Kitchen KOT, QR Self-Service, and Multi-Branch reporting work
          together for your team.
        </p>
      </div>
      <DemoRequestForm />
    </div>
  );
}
