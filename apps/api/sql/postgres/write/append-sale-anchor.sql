WITH latest_sale AS (
  SELECT o.id, o.date, o.quantity
  FROM operations o
  JOIN sales s ON s.operation_id = o.id
  WHERE o.kind = 'sale' AND o.product_id = $1 AND o.id <> $2
  ORDER BY o.date DESC, o.id DESC
  LIMIT 1
), latest_receipt AS (
  SELECT max(date) AS date FROM operations
  WHERE kind = 'receipt' AND product_id = $1
), last_links AS (
  SELECT r.id, r.date, r.product_id, a.quantity
  FROM latest_sale s
  JOIN allocations a ON a.sale_id = s.id
  LEFT JOIN operations r ON r.id = a.receipt_id
)
SELECT b.date::text AS receipt_date, s.date::text AS sale_date,
  s.quantity::text AS sale_quantity,
  (SELECT coalesce(sum(quantity), 0)::text FROM last_links) AS allocated,
  NOT EXISTS (
    SELECT 1 FROM last_links x
    WHERE x.product_id IS DISTINCT FROM $1 OR x.date > s.date
  ) AS links_valid,
  r.id::text AS anchor_id, r.date::text AS anchor_date
FROM latest_receipt b
LEFT JOIN latest_sale s ON true
LEFT JOIN LATERAL (
  SELECT id, date FROM last_links
  ORDER BY date DESC, id DESC
  LIMIT 1
) r ON true
