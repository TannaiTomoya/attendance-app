CREATE TABLE `line_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`label` text NOT NULL,
	`employee_name` text DEFAULT '' NOT NULL,
	`employee_email` text DEFAULT '' NOT NULL,
	`is_admin` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `line_connections_target_id_unique` ON `line_connections` (`target_id`);--> statement-breakpoint
CREATE INDEX `idx_line_connections_email` ON `line_connections` (`employee_email`);--> statement-breakpoint
CREATE INDEX `idx_line_connections_type_active` ON `line_connections` (`target_type`,`active`);--> statement-breakpoint
CREATE TABLE `line_pairing_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`kind` text NOT NULL,
	`employee_name` text DEFAULT '' NOT NULL,
	`employee_email` text DEFAULT '' NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `line_pairing_codes_code_hash_unique` ON `line_pairing_codes` (`code_hash`);--> statement-breakpoint
CREATE INDEX `idx_line_pairing_codes_kind_expires` ON `line_pairing_codes` (`kind`,`expires_at`);--> statement-breakpoint
CREATE TABLE `notification_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`event_type` text NOT NULL,
	`connection_id` text NOT NULL,
	`target_type` text NOT NULL,
	`target_label` text NOT NULL,
	`status` text NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_notification_logs_created_at` ON `notification_logs` (`created_at`);--> statement-breakpoint
PRAGMA optimize;
