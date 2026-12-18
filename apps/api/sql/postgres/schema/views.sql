-- The expenses primary key lets each filtered maximum select at most one amount.
CREATE VIEW expim.sale_facts AS
SELECT
  o.id,
  o.date,
  o.product_id,
  l.market,
  l.sku,
  o.quantity,
  s.unit_price,
  coalesce(max(e.amount) FILTER (WHERE e.kind = 'commission'), 0) AS commission,
  coalesce(max(e.amount) FILTER (WHERE e.kind = 'logistics'), 0) AS logistics,
  coalesce(max(e.amount) FILTER (WHERE e.kind = 'ads'), 0) AS ads
FROM expim.operations AS o
JOIN expim.sales AS s ON s.operation_id = o.id
JOIN expim.listings AS l ON l.id = s.listing_id
LEFT JOIN expim.expenses AS e ON e.sale_id = s.operation_id
GROUP BY o.id, l.id, s.operation_id;
