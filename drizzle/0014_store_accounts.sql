CREATE TABLE IF NOT EXISTS `users` (
 `email` text PRIMARY KEY NOT NULL,
 `password_hash` text NOT NULL,
 `password_salt` text NOT NULL,
 `status` text NOT NULL DEFAULT 'active',
 `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `store_members` (
 `store_id` text NOT NULL,
 `email` text NOT NULL,
 `role` text NOT NULL,
 `created_at` integer NOT NULL,
 PRIMARY KEY (`store_id`,`email`),
 FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE cascade,
 FOREIGN KEY (`email`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_store_members_email` ON `store_members` (`email`,`store_id`);
