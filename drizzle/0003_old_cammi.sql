ALTER TABLE `orders` ADD `cpf_hash` text;--> statement-breakpoint
CREATE INDEX `idx_orders_cpf_hash` ON `orders` (`cpf_hash`);