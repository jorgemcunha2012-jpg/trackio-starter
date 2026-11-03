CREATE INDEX IF NOT EXISTS `idx_orders_paid_at` ON `orders` (`paid_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_orders_phone_digits` ON `orders` (REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(`phone`,'+',''),' ',''),'(',''),')',''),'-',''),'.',''));
