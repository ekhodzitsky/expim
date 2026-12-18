export const configure = "SET search_path = expim, pg_catalog; SET DateStyle TO 'ISO, YMD'"
export const begin = 'BEGIN'
export const rollback = 'ROLLBACK'
export const commit = 'COMMIT'
export const addCatalog = `
WITH catalog AS (
 INSERT INTO products(id,name)
 SELECT n, 'Товар ' || n FROM generate_series(1,$1::integer) n RETURNING id
)
INSERT INTO listings(id,product_id,market,sku) SELECT id,id,$2,'SKU-' || id FROM catalog`

export const batch = `
WITH data AS (
 SELECT * FROM jsonb_to_recordset($1) AS t(id bigint,key text,kind text,payload text,
 product bigint,day date,qty bigint,price bigint,fee bigint)
), accepted AS (
 INSERT INTO commands(id,kind,canonical_payload,outcome)
 SELECT key,kind,payload,'ok' FROM data RETURNING id
), movements AS (
 INSERT INTO operations(id,command_id,kind,product_id,date,quantity)
 SELECT d.id,key,kind,product,day,qty FROM data d JOIN accepted c ON c.id=d.key
), bought AS (
 INSERT INTO receipts(operation_id,unit_cost)
 SELECT d.id,price FROM data d JOIN accepted c ON c.id=d.key WHERE kind='receipt'
), sold AS (
 INSERT INTO sales(operation_id,listing_id,unit_price)
 SELECT d.id,product,price FROM data d JOIN accepted c ON c.id=d.key
 WHERE kind='sale' RETURNING operation_id AS id
)
INSERT INTO expenses(sale_id,kind,amount)
SELECT id,'commission',fee FROM data JOIN sold USING (id) WHERE fee>0`

export const info = 'SELECT count(*)::integer AS links, version() AS version FROM allocations'
export const backup = 'CREATE TEMP TABLE baseline AS TABLE allocations'
export const clearLinks = 'TRUNCATE allocations'
export const undo = [
  'DELETE FROM expenses WHERE sale_id IN (SELECT id FROM operations WHERE command_id=$1)',
  'DELETE FROM sales WHERE operation_id IN (SELECT id FROM operations WHERE command_id=$1)',
  'DELETE FROM receipts WHERE operation_id IN (SELECT id FROM operations WHERE command_id=$1)',
  'DELETE FROM operations WHERE command_id=$1',
  'DELETE FROM commands WHERE id=$1',
]
export const restoreLinks = 'INSERT INTO allocations TABLE baseline'

export const lockProduct = 'SELECT id FROM products WHERE id=$1 FOR UPDATE'
export const latestMovement = 'SELECT max(date)::text AS latest FROM operations WHERE product_id=$1'
export const openLots = `SELECT r.operation_id AS id,
 (o.quantity - coalesce(sum(a.quantity),0))::bigint remaining
 FROM receipts r JOIN operations o ON o.id=r.operation_id
 LEFT JOIN allocations a ON a.receipt_id=r.operation_id
 WHERE o.product_id=$1 GROUP BY r.operation_id,o.id
 HAVING o.quantity > coalesce(sum(a.quantity),0) ORDER BY o.date,o.id`
export const insertCommand =
  "INSERT INTO commands(id,kind,canonical_payload,outcome) VALUES ($1,'sale',$2,'ok')"
export const insertSale = `WITH target AS (
 SELECT coalesce(max(id),0)+1 AS id FROM operations
), listing AS (
 SELECT id,product_id FROM listings WHERE product_id=$5 AND market=$6
), movement AS (
 INSERT INTO operations(id,command_id,kind,product_id,date,quantity)
 SELECT target.id,$1,'sale',product_id,$2,$3 FROM listing CROSS JOIN target RETURNING id
), inserted AS (
 INSERT INTO sales(operation_id,listing_id,unit_price)
 SELECT movement.id,listing.id,$4 FROM movement CROSS JOIN listing RETURNING operation_id
)
SELECT operation_id AS id FROM inserted`
export const insertLink = 'INSERT INTO allocations VALUES ($1,$2,$3)'
