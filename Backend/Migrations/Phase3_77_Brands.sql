-- Phase 3.77: Super Admin Multi-Brand Management
-- Non-destructive migration: creates brands table if missing.
-- Rollback: DROP TABLE IF EXISTS brands;

CREATE TABLE IF NOT EXISTS brands (
    brand_id BIGINT NOT NULL AUTO_INCREMENT,
    organization_id BIGINT NOT NULL,
    name VARCHAR(120) NOT NULL,
    brand_key VARCHAR(80) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    logo_url VARCHAR(500) NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Active',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (brand_id),
    UNIQUE KEY ux_brands_brand_key (brand_key),
    KEY ix_brands_org_id (organization_id),
    KEY ix_brands_status (status),
    CONSTRAINT fk_brands_org
        FOREIGN KEY (organization_id) REFERENCES organizations (organization_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
