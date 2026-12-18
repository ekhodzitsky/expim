WITH candidates AS MATERIALIZED (
  SELECT id, date, quantity
  FROM operations
  WHERE kind = 'receipt' AND product_id = $1
    AND (date, id) > ($2::date, $3::bigint)
  ORDER BY date, id
  LIMIT $4
)
SELECT
  r.id::text,
  r.date::text,
  r.quantity::text,
  usage.used,
  usage.links_valid
FROM candidates r
CROSS JOIN LATERAL (
  SELECT coalesce(sum(a.quantity), 0)::text AS used,
    NOT coalesce(bool_or(s.product_id IS DISTINCT FROM $1 OR s.date < r.date), false) AS links_valid
  FROM allocations a
  LEFT JOIN operations s ON s.id = a.sale_id
  WHERE a.receipt_id = r.id
) usage
ORDER BY r.date, r.id
