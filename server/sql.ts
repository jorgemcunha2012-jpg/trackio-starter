// Join indexed by the checkout ID encoded in a message ID.
export const checkoutMessageJoin="m.kind IN ('checkout_started','checkout_recovery') AND c.id=substr(m.id,10,instr(substr(m.id,10),CASE WHEN m.kind='checkout_started' THEN ':started' ELSE ':recovery' END)-1)";
