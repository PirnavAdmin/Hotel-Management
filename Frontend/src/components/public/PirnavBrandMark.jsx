import React from "react";

export const PIRNAV_BRAND = {
  name: "PIRNAV",
  company: "PIRNAV Software Solutions",
  email: "contact@pirnav.com",
  // Drop the official PIRNAV logo image path (e.g. "/pirnav-logo.png") here when available.
  logoSrc: "",
};

export const PIRNAV_LOGO_SRC = "/pirnav-logo.png";

export default function PirnavBrandMark({
  compact = false,
  badgeClassName = "saas-brand-mark",
  officialLogo = false,
}) {
  if (officialLogo || PIRNAV_BRAND.logoSrc) {
    return (
      <span className={`${badgeClassName} saas-brand-image`}>
        <img
          src={PIRNAV_BRAND.logoSrc || PIRNAV_LOGO_SRC}
          alt={`${PIRNAV_BRAND.name} ${PIRNAV_BRAND.company}`}
          style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
        />
      </span>
    );
  }

  return (
    <span className={badgeClassName} aria-hidden="true">
      {compact ? "P" : "P"}
    </span>
  );
}
