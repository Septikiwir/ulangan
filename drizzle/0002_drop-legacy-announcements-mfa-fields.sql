ALTER TABLE "allowed_domains" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "allowed_domains" CASCADE;--> statement-breakpoint
DROP TABLE "password_reset_tokens" CASCADE;--> statement-breakpoint
DROP INDEX "exams_pub_idx";--> statement-breakpoint
ALTER TABLE "system_settings" ALTER COLUMN "school_name" SET DEFAULT 'SMPN 4 Matan Hilir Selatan';--> statement-breakpoint
ALTER TABLE "classes" DROP COLUMN "archived_at";--> statement-breakpoint
ALTER TABLE "exams" DROP COLUMN "publication_status";--> statement-breakpoint
ALTER TABLE "exams" DROP COLUMN "is_postponed";--> statement-breakpoint
ALTER TABLE "exams" DROP COLUMN "archived_at";