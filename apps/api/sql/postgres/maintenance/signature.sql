-- Detect DDL drift without depending on data, sequence positions, owners or catalog OIDs.
WITH namespace AS (
  SELECT oid FROM pg_namespace WHERE nspname='expim'
), relations AS (
  SELECT oid, relname, relkind FROM pg_class WHERE relnamespace IN (SELECT oid FROM namespace)
), definitions(entry) AS (
  SELECT jsonb_build_array('relation', relname, relkind) FROM relations
  UNION ALL
  SELECT jsonb_build_array('column', r.relname, a.attnum, a.attname,
                           format_type(a.atttypid,a.atttypmod), a.attnotnull, a.attidentity,
                           pg_get_expr(d.adbin,d.adrelid))
  FROM relations r JOIN pg_attribute a ON r.oid=a.attrelid
  LEFT JOIN pg_attrdef d ON d.adrelid=r.oid AND d.adnum=a.attnum
  WHERE r.relkind IN ('r', 'v') AND a.attnum>0 AND NOT a.attisdropped
  UNION ALL
  SELECT jsonb_build_array('view', relname, pg_get_viewdef(oid, true))
  FROM relations WHERE relkind='v'
  UNION ALL
  SELECT jsonb_build_array('constraint', r.relname, c.conname, pg_get_constraintdef(c.oid))
  FROM relations r JOIN pg_constraint c ON r.oid=c.conrelid
  UNION ALL
  SELECT jsonb_build_array('index', pg_get_indexdef(oid)) FROM relations WHERE relkind='i'
  UNION ALL
  SELECT jsonb_build_array('trigger', t.tgenabled, pg_get_triggerdef(t.oid))
  FROM relations r JOIN pg_trigger t ON r.oid=t.tgrelid WHERE NOT t.tgisinternal
  UNION ALL
  SELECT jsonb_build_array('function', pg_get_functiondef(oid))
  FROM pg_proc WHERE pronamespace IN (SELECT oid FROM namespace) AND prokind='f'
)
SELECT encode(sha256(convert_to(jsonb_agg(entry ORDER BY entry)::text,'UTF8')),'hex') AS digest
FROM definitions;
