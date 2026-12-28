-- Phase 4.02: Staff Attendance Enhancements (branch scoping, breaks, net/overtime hours, admin edit audit)
-- Safe, idempotent MySQL migration for hoteldb.attendances

ALTER TABLE attendances
  ADD COLUMN IF NOT EXISTS branch_id BIGINT NULL,
  ADD COLUMN IF NOT EXISTS break_start DATETIME NULL,
  ADD COLUMN IF NOT EXISTS break_end DATETIME NULL,
  ADD COLUMN IF NOT EXISTS break_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS overtime_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS edited_by_user_id BIGINT NULL,
  ADD COLUMN IF NOT EXISTS edited_at DATETIME NULL,
  ADD COLUMN IF NOT EXISTS edit_reason VARCHAR(300) NULL;

CREATE INDEX idx_attendances_branch_checkin ON attendances (branch_id, check_in);
