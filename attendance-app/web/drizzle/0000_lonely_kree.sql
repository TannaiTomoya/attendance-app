CREATE TABLE `attendance_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`start_time` text DEFAULT '' NOT NULL,
	`end_time` text DEFAULT '' NOT NULL,
	`break_minutes` integer DEFAULT 0 NOT NULL,
	`work_minutes` integer DEFAULT 0 NOT NULL,
	`overtime_minutes` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`enjoyment` integer DEFAULT 3 NOT NULL,
	`importance` integer DEFAULT 3 NOT NULL,
	`stress` integer DEFAULT 3 NOT NULL,
	`cognitive_load` integer DEFAULT 3 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_attendance_logs_date_name` ON `attendance_logs` (`date`,`name`);--> statement-breakpoint
CREATE INDEX `idx_attendance_logs_date` ON `attendance_logs` (`date`);--> statement-breakpoint
CREATE TABLE `attendance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_name` text NOT NULL,
	`employee_email` text NOT NULL,
	`date` text NOT NULL,
	`actual_start` text NOT NULL,
	`actual_end` text NOT NULL,
	`actual_break_minutes` integer DEFAULT 60 NOT NULL,
	`work_minutes` integer NOT NULL,
	`overtime_minutes` integer NOT NULL,
	`actual_work_content` text DEFAULT '' NOT NULL,
	`memo` text DEFAULT '' NOT NULL,
	`status` text DEFAULT '確定' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_attendance_records_date_email` ON `attendance_records` (`date`,`employee_email`);--> statement-breakpoint
CREATE INDEX `idx_attendance_records_date` ON `attendance_records` (`date`);--> statement-breakpoint
CREATE TABLE `daily_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_name` text NOT NULL,
	`employee_email` text NOT NULL,
	`date` text NOT NULL,
	`work_type` text NOT NULL,
	`planned_start` text NOT NULL,
	`planned_end` text NOT NULL,
	`planned_break_minutes` integer DEFAULT 60 NOT NULL,
	`work_content` text DEFAULT '' NOT NULL,
	`work_place` text DEFAULT '' NOT NULL,
	`memo` text DEFAULT '' NOT NULL,
	`status` text DEFAULT '登録済' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_daily_reports_date_email` ON `daily_reports` (`date`,`employee_email`);--> statement-breakpoint
CREATE INDEX `idx_daily_reports_date` ON `daily_reports` (`date`);--> statement-breakpoint
CREATE TABLE `leave_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_name` text NOT NULL,
	`employee_email` text NOT NULL,
	`request_date` text NOT NULL,
	`target_date` text NOT NULL,
	`leave_type` text NOT NULL,
	`acquisition_type` text NOT NULL,
	`reason` text NOT NULL,
	`reason_detail` text DEFAULT '' NOT NULL,
	`days_count` real DEFAULT 1 NOT NULL,
	`status` text DEFAULT '申請中' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_leave_requests_target_date` ON `leave_requests` (`target_date`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`description` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settings_key_unique` ON `settings` (`key`);--> statement-breakpoint
PRAGMA optimize;
