// Fetch size for server-side history cursors; it bounds memory per page.
const HISTORY_BATCH = 2048

// Probe every report join and orphan before reading the view.
export const REPORT_INTEGRITY = `
  -- Dated operations require a valid command and exactly one matching subtype.
  -- Subtype rows and allocations without a sale operation have no date, so those
  -- orphan checks stay global.
  SELECT 1 FROM expim.operations AS o
  LEFT JOIN expim.commands AS c ON c.id = o.command_id
  LEFT JOIN expim.receipts AS r ON r.operation_id = o.id
  LEFT JOIN expim.sales AS s ON s.operation_id = o.id
  WHERE o.date <= $1 AND (
    c.id IS NULL OR c.outcome <> 'ok' OR c.kind <> o.kind OR
    (o.kind = 'receipt' AND (r.operation_id IS NULL OR s.operation_id IS NOT NULL)) OR
    (o.kind = 'sale' AND (s.operation_id IS NULL OR r.operation_id IS NOT NULL))
  )
  UNION ALL
  SELECT 1 FROM expim.sales AS s
  JOIN expim.operations AS o ON o.id = s.operation_id
  WHERE o.date <= $1
    AND NOT EXISTS (SELECT FROM expim.listings AS l WHERE l.id = s.listing_id)
  UNION ALL
  SELECT 1 FROM expim.sales AS s
  WHERE NOT EXISTS (SELECT FROM expim.operations AS o WHERE o.id = s.operation_id)
  UNION ALL
  SELECT 1 FROM expim.receipts AS r
  WHERE NOT EXISTS (SELECT FROM expim.operations AS o WHERE o.id = r.operation_id)
  UNION ALL
  SELECT 1 FROM expim.allocations AS a
  LEFT JOIN expim.operations AS o ON o.id = a.sale_id
  WHERE o.id IS NULL OR (
    o.date <= $1 AND NOT EXISTS (
      SELECT FROM expim.sales AS s WHERE s.operation_id = a.sale_id
    )
  )
  UNION ALL
  SELECT 1 FROM expim.allocations AS a
  JOIN expim.operations AS o ON o.id = a.sale_id
  WHERE o.date <= $1 AND NOT EXISTS (
    SELECT FROM expim.receipts AS r WHERE r.operation_id = a.receipt_id
  )
  LIMIT 1
`

// Cursor over sales before the cutoff, oldest first.
export const DECLARE_SALES = `
  DECLARE report_sales NO SCROLL CURSOR FOR
  SELECT id, date::text, product_id, market, sku, quantity, unit_price,
    commission, logistics, ads
  FROM expim.sale_facts
  WHERE date < $1
  ORDER BY date, id
`

// Cursor over sale allocations before the cutoff.
export const DECLARE_ALLOCATIONS = `
  DECLARE report_allocations NO SCROLL CURSOR FOR
  SELECT s.date::text AS sale_date, a.sale_id, a.receipt_id, a.quantity
  FROM expim.allocations AS a
  JOIN expim.operations AS s ON s.id = a.sale_id
  LEFT JOIN expim.operations AS r ON r.id = a.receipt_id
  WHERE s.date < $1
  ORDER BY s.date, s.id, r.date, r.id
`

// Fetch the next page of report sales.
export const FETCH_SALES = `FETCH FORWARD ${HISTORY_BATCH} FROM report_sales`

// Fetch the next page of allocation links.
export const FETCH_ALLOCATIONS = `FETCH FORWARD ${HISTORY_BATCH} FROM report_allocations`

// Close both report history cursors before returning the connection.
export const CLOSE_HISTORY = 'CLOSE report_sales; CLOSE report_allocations'
