DROP TABLE "announcement_targets" CASCADE;--> statement-breakpoint
DROP TABLE "announcements" CASCADE;--> statement-breakpoint
ALTER TABLE "exams" DROP COLUMN "platform_name";--> statement-breakpoint
ALTER TABLE "system_settings" DROP COLUMN "student_auth_enabled";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "mfa_enabled";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "mfa_secret";