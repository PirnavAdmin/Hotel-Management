-- Phase 3.83: Super Admin Persistent Notifications
-- Non-destructive migration: creates platform_notifications if missing.
-- Rollback: DROP TABLE IF EXISTS platform_notifications;

CREATE TABLE IF NOT EXISTS platform_notifications (
    platform_notification_id BIGINT NOT NULL AUTO_INCREMENT,
    title VARCHAR(160) NOT NULL,
    message VARCHAR(1000) NOT NULL,
    category VARCHAR(60) NOT NULL DEFAULT 'System',
    severity VARCHAR(30) NOT NULL DEFAULT 'Info',
    scope VARCHAR(30) NOT NULL DEFAULT 'Platform',
    target_organization_id BIGINT NULL,
    target_user_id BIGINT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    read_at DATETIME NULL,
    is_archived TINYINT(1) NOT NULL DEFAULT 0,
    archived_at DATETIME NULL,
    dedupe_key VARCHAR(120) NULL,
    created_by_user_id BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (platform_notification_id),
    KEY ix_platform_notifications_created_at (created_at),
    KEY ix_platform_notifications_scope (scope),
    KEY ix_platform_notifications_org (target_organization_id),
    KEY ix_platform_notifications_user (target_user_id),
    KEY ix_platform_notifications_read (is_read),
    KEY ix_platform_notifications_archived (is_archived),
    KEY ix_platform_notifications_dedupe (dedupe_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
