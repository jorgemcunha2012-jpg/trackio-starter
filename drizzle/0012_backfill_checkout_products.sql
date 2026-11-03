UPDATE `orders`
SET
  `product`=(SELECT c.product FROM checkout_sessions c WHERE c.email=orders.email AND c.created_at BETWEEN orders.paid_at-86400000 AND orders.paid_at ORDER BY c.created_at DESC LIMIT 1),
  `store_id`=(SELECT c.store_id FROM checkout_sessions c WHERE c.email=orders.email AND c.created_at BETWEEN orders.paid_at-86400000 AND orders.paid_at ORDER BY c.created_at DESC LIMIT 1)
WHERE `product`='Sua compra'
  AND EXISTS (SELECT 1 FROM checkout_sessions c WHERE c.email=orders.email AND c.created_at BETWEEN orders.paid_at-86400000 AND orders.paid_at);
--> statement-breakpoint
UPDATE `checkout_sessions`
SET `completed_at`=(SELECT MIN(o.paid_at) FROM orders o WHERE o.email=checkout_sessions.email AND o.product=checkout_sessions.product AND o.store_id=checkout_sessions.store_id AND o.paid_at BETWEEN checkout_sessions.created_at AND checkout_sessions.created_at+86400000)
WHERE `completed_at` IS NULL
  AND EXISTS (SELECT 1 FROM orders o WHERE o.email=checkout_sessions.email AND o.product=checkout_sessions.product AND o.store_id=checkout_sessions.store_id AND o.paid_at BETWEEN checkout_sessions.created_at AND checkout_sessions.created_at+86400000);
--> statement-breakpoint
UPDATE `messages`
SET
  `subject`=(SELECT o.product FROM orders o WHERE o.id=messages.order_id),
  `html`=REPLACE(`html`,'Sua compra',(SELECT o.product FROM orders o WHERE o.id=messages.order_id))
WHERE `html` LIKE '%Sua compra%'
  AND EXISTS (SELECT 1 FROM orders o WHERE o.id=messages.order_id AND o.product<>'Sua compra');
