-- Additive only: every existing account becomes a regular user; no behaviour changes until an admin is granted.
ALTER TABLE "bday_user" ADD COLUMN     "banExpires" TIMESTAMP(3),
ADD COLUMN     "banReason" TEXT,
ADD COLUMN     "banned" BOOLEAN DEFAULT false,
ADD COLUMN     "role" TEXT NOT NULL DEFAULT 'user';

-- Required by the Better Auth admin plugin schema; impersonation itself stays disabled.
ALTER TABLE "bday_session" ADD COLUMN     "impersonatedBy" TEXT;

-- Platform-level configuration edited in the admin console (SMTP, site, scheduler state).
CREATE TABLE "bday_platform_setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bday_platform_setting_pkey" PRIMARY KEY ("key")
);

-- Append-only administrative audit trail; deliberately without foreign keys so entries survive account deletion.
CREATE TABLE "bday_admin_audit_log" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "detail" JSONB NOT NULL,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bday_admin_audit_log_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bday_admin_audit_log_action_check" CHECK (char_length("action") BETWEEN 1 AND 64)
);

CREATE INDEX "bday_admin_audit_log_createdAt_idx" ON "bday_admin_audit_log"("createdAt");

CREATE INDEX "bday_admin_audit_log_actorId_createdAt_idx" ON "bday_admin_audit_log"("actorId", "createdAt");
