ALTER TABLE `daily_reports` ADD COLUMN `planned_work_items` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `attendance_records` ADD COLUMN `actual_work_items` text DEFAULT '[]' NOT NULL;
