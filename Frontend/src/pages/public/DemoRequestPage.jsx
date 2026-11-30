import React from "react";
import "../../styles/publicSaas.css";
import PublicNavbar from "../../components/public/PublicNavbar";
import DemoRequestContent from "../../components/public/DemoRequestContent";
import PublicFooter from "../../components/public/PublicFooter";

export default function DemoRequestPage() {
  return (
    <div className="saas-page">
      <PublicNavbar />
      <main className="saas-section">
        <div className="saas-container" style={{ maxWidth: 820 }}>
          <DemoRequestContent />
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
