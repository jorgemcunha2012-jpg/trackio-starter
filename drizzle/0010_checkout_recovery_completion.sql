ALTER TABLE `checkout_sessions` ADD `completed_at` integer;
--> statement-breakpoint
CREATE INDEX `idx_checkout_sessions_recovery` ON `checkout_sessions` (`email`,`product`,`store_id`,`created_at`);
