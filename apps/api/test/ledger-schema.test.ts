import { test } from 'node:test'
import assert from 'node:assert/strict'

import { fixture, temporaryDatabase } from './postgres/fixture.ts'
import { all, connect, pairs, session } from './ledger/support.ts'

test('fresh install and reopen preserve the exact seed and constraints', async (t) => {
  const db = await fixture(t)
  await using next = session(db.url)
  await next.db.initialize()
  assert.deepEqual(await next.db.report(all), await db.report(all))
  await using sql = await connect(db.url)
  const { client } = sql
  const counts = await client.query(`SELECT
    (SELECT count(*) FROM products) AS products,
    (SELECT count(*) FROM operations) AS operations,
    (SELECT count(*) FROM receipts) AS receipts,
    (SELECT count(*) FROM sales) AS sales,
    (SELECT count(*) FROM expenses) AS expenses,
    (SELECT count(DISTINCT sku) FROM listings WHERE product_id=1) AS skus`)
  assert.deepEqual(counts.rows, [
    { products: '2', operations: '6', receipts: '3', sales: '3', expenses: '9', skus: '2' },
  ])
  assert.deepEqual(await pairs(client), [
    ['4', '1', '1'],
    ['4', '2', '1'],
    ['5', '2', '1'],
    ['6', '3', '2'],
  ])
})

test('PostgreSQL constraints protect catalog, references, dates and amounts', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  for (const [query, code] of [
    ['DELETE FROM listings WHERE id=1', '23503'],
    ['UPDATE listings SET product_id=2 WHERE id=2', 'P0001'],
    ["INSERT INTO listings VALUES (4,1,'WB','NEW')", '23505'],
    ["INSERT INTO listings VALUES (4,2,'WB',chr(9))", '23514'],
    ["INSERT INTO products VALUES (0,'Invalid')", '23514'],
    ["UPDATE products SET name=' ' WHERE id=1", '23514'],
    ['UPDATE operations SET quantity=0', '23514'],
    ['UPDATE operations SET product_id=999', '23503'],
    ['UPDATE receipts SET unit_cost=9223372036854775808', '22003'],
    ["UPDATE operations SET date='2027-02-29'", '22008'],
    ["UPDATE operations SET date='10000-01-01'", '23514'],
    ['UPDATE expenses SET amount=-1', '23514'],
    ['UPDATE allocations SET quantity=0', '23514'],
  ] as const) {
    await assert.rejects(sql.client.query(query), { code }, query)
  }
  await db.verify()
})

test('an unrelated schema is never used as an empty installation', async (t) => {
  const isolated = await temporaryDatabase()
  t.after(isolated.drop)
  await using sql = await connect(isolated.url)
  await sql.client.query(
    'CREATE SCHEMA IF NOT EXISTS expim; CREATE TABLE expim.unrelated(id int); INSERT INTO expim.unrelated VALUES (42)',
  )
  await using next = session(isolated.url)
  await assert.rejects(next.db.initialize())
  assert.deepEqual((await sql.client.query('SELECT id FROM unrelated')).rows, [{ id: 42 }])
  assert.deepEqual(
    (await sql.client.query("SELECT to_regclass('expim.commands') AS commands")).rows,
    [{ commands: null }],
  )
})

for (const mutation of [
  "COMMENT ON SCHEMA expim IS 'EXPIM PostgreSQL v99'",
  'DROP TRIGGER sales_operation_invariant ON sales',
  'ALTER TABLE receipts DISABLE TRIGGER receipts_operation_invariant',
  'DROP INDEX operations_product_history',
  'DELETE FROM ledger_identity',
]) {
  test(`reopen refuses an unsupported database: ${mutation}`, async (t) => {
    const db = await fixture(t)
    await using sql = await connect(db.url)
    await sql.client.query(mutation)
    const before = await pairs(sql.client)
    await using next = session(db.url)
    await assert.rejects(next.db.initialize())
    assert.deepEqual(await pairs(sql.client), before)
  })
}

test('failed import rolls back schema creation and permits a fresh installation', async (t) => {
  const isolated = await temporaryDatabase()
  t.after(isolated.drop)
  await using next = session(isolated.url)
  const interrupted = new Error('interrupted import')
  await assert.rejects(
    next.db.import(async (client) => {
      await client.query("INSERT INTO products(name) VALUES ('Incomplete')")
      throw interrupted
    }),
    interrupted,
  )
  await using sql = await connect(isolated.url)
  assert.deepEqual(
    (await sql.client.query("SELECT to_regclass('expim.products') AS products")).rows,
    [{ products: null }],
  )
  await next.db.initialize()
  assert.equal((await next.db.report(all)).products.length, 2)
})
