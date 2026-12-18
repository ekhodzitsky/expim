-- Called only for new identities created in the current transaction.
SELECT setval(pg_get_serial_sequence('expim.products','id'), coalesce(max(id),1), max(id) IS NOT NULL)
FROM expim.products;
SELECT setval(pg_get_serial_sequence('expim.listings','id'), coalesce(max(id),1), max(id) IS NOT NULL)
FROM expim.listings;
SELECT setval(pg_get_serial_sequence('expim.operations','id'), coalesce(max(id),1), max(id) IS NOT NULL)
FROM expim.operations;
