-- Sales and their expenses through an inclusive end date, as read by the report.
-- Run from the repository root: psql -v report_end=2026-12-07 -f apps/api/sql/postgres/report-sales.sql.
-- Unit prices and expenses are shown in kopecks.
-- The report reads FIFO allocations separately and applies the start date to period totals.
SELECT
  id,
  date,
  product_id,
  market,
  sku,
  quantity,
  unit_price,
  commission,
  logistics,
  ads
FROM expim.sale_facts
WHERE date <= :'report_end'::date
ORDER BY date, id;
