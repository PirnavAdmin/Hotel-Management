-- Phase 3.47: Server-side User Sessions & Immediate Revocation
-- Non-destructive migration: creates user_sessions if missing.

CREATE TABLE IF NOT EXISTS user_sessions (
    user_session_id BIGINT NOT NULL AUTO_INCREMENT,
    session_key VARCHAR(64) NOT NULL,
    user_id BIGINT NOT NULL,
    organization_id BIGINT NULL,
    restaurant_id BIGINT NULL,
    branch_id BIGINT NULL,
    role_name VARCHAR(60) NOT NULL DEFAULT '',
    issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    revoked_by_user_id BIGINT NULL,
    revocation_reason VARCHAR(300) NULL,
    PRIMARY KEY (user_session_id),
    UNIQUE KEY ux_user_sessions_session_key (session_key),
    KEY ix_user_sessions_user_id (user_id),
    KEY ix_user_sessions_revoked_at (revoked_at),
    KEY ix_user_sessions_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
