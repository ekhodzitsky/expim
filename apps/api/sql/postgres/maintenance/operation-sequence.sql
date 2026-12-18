-- Never consume an ID while inspecting the database. A rolled-back write can leave a gap.
-- Before the first call (including setval(..., false)), last_value is the next ID itself.
WITH positions(sequence_id, last_id, last_value, called) AS (
  SELECT 'expim.products_id_seq'::regclass, (SELECT max(id) FROM expim.products), last_value, is_called
  FROM expim.products_id_seq
  UNION ALL
  SELECT 'expim.listings_id_seq'::regclass, (SELECT max(id) FROM expim.listings), last_value, is_called
  FROM expim.listings_id_seq
  UNION ALL
  SELECT 'expim.operations_id_seq'::regclass, (SELECT max(id) FROM expim.operations), last_value, is_called
  FROM expim.operations_id_seq
)
SELECT 1
FROM positions p JOIN pg_sequence s ON s.seqrelid=p.sequence_id
WHERE s.seqincrement <> 1 OR s.seqcycle OR s.seqcache <> 1
   OR (p.called AND p.last_value >= s.seqmax)
   OR p.last_value < coalesce(p.last_id, 0)
   OR (NOT p.called AND p.last_value = p.last_id)
LIMIT 1
