CREATE TABLE `checkout_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`product` text NOT NULL,
	`checkout_url` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_checkout_sessions_email` ON `checkout_sessions` (`email`);
