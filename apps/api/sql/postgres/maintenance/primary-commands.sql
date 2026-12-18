-- Cast integer facts before building JSON so that decoding never rounds a bigint.
-- sale_facts is the only source of sale expense aggregation. FIFO links play no role here.
SELECT c.id, c.kind, c.outcome, c.canonical_payload AS payload,
       c.refusal_date::text AS day, c.shortage::text AS shortage,
       o.id::text AS expected, r.operation_id::text AS receipt,
       s.operation_id::text AS sale, f.sku,
       CASE
         WHEN r.operation_id IS NOT NULL THEN jsonb_build_object(
           'date', o.date, 'quantity', o.quantity::text, 'productId', o.product_id::text,
           'unitCost', r.unit_cost::text)
         WHEN s.operation_id IS NOT NULL THEN jsonb_build_object(
           'date', f.date, 'quantity', f.quantity::text, 'productId', f.product_id::text,
           'market', f.market, 'unitPrice', f.unit_price::text,
           'commission', f.commission::text, 'logistics', f.logistics::text,
           'ads', f.ads::text)
       END AS actual
FROM expim.commands AS c
LEFT JOIN expim.operations AS o ON o.command_id = c.id
LEFT JOIN expim.receipts AS r ON r.operation_id = o.id
LEFT JOIN expim.sales AS s ON s.operation_id = o.id
LEFT JOIN expim.sale_facts AS f ON f.id = s.operation_id
