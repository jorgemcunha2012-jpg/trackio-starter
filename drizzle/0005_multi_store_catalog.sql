CREATE TABLE `stores` (
 `id` text PRIMARY KEY NOT NULL,
 `slug` text NOT NULL,
 `name` text NOT NULL,
 `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stores_slug_unique` ON `stores` (`slug`);
--> statement-breakpoint
INSERT OR IGNORE INTO `stores` (`id`,`slug`,`name`,`created_at`) VALUES ('principal','principal','Trackio',0);
--> statement-breakpoint
CREATE TABLE `product_catalog` (
 `source_code` text PRIMARY KEY NOT NULL,
 `store_id` text NOT NULL,
 `product_name` text NOT NULL,
 `created_at` integer NOT NULL,
 FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `orders` ADD `store_id` text NOT NULL DEFAULT 'principal';
--> statement-breakpoint
ALTER TABLE `checkout_sessions` ADD `store_id` text NOT NULL DEFAULT 'principal';
--> statement-breakpoint
CREATE INDEX `idx_orders_store` ON `orders` (`store_id`,`paid_at`);
