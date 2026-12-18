import { test } from 'node:test'
import assert from 'node:assert/strict'

import { StorageError } from '../src/postgres/storage-error.ts'
import type { Database } from '../src/postgres/database.ts'

import { fixture, temporaryDatabase } from './postgres/fixture.ts'
import { publishFixtureBackup, connect, receipt, sale, pairs, session } from './ledger/support.ts'

function integrity(error: unknown) {
  return error instanceof StorageError && error.code === 'integrity_error'
}

async function rejectCorruption(db: Database, mutation: string, partialRestore = false) {
  await using sql = await connect(db.url)
  const before = await pairs(sql.client)
  // Simulate an interrupted data-only restore with disabled FK triggers on the test database.
  if (partialRestore) await sql.client.query('BEGIN; SET LOCAL session_replication_role=replica')
  const changed = await sql.client.query(mutation)
  if (partialRestore) await sql.client.query('COMMIT')
  assert.equal(changed.rowCount, 1)
  await using next = session(db.url)
  await assert.rejects(next.db.initialize(), integrity)
  await assert.rejects(db.verify(), integrity)
  await assert.rejects(db.rebuild(publishFixtureBackup), integrity)
  assert.deepEqual(await pairs(sql.client), before)
}

async function rejectOrphanAllocation(db: Database, mutation: string) {
  await using sql = await connect(db.url)
  const before = await pairs(sql.client)
  await sql.client.query('BEGIN; SET LOCAL session_replication_role=replica')
  const changed = await sql.client.query(mutation)
  await sql.client.query('COMMIT')
  assert.equal(changed.rowCount, 1)
  const corrupted = await pairs(sql.client)
  assert.notDeepEqual(corrupted, before)
  await using next = session(db.url)
  await assert.rejects(next.db.initialize(), integrity)
  await assert.rejects(db.verify(), integrity)
  await assert.rejects(db.rebuild(publishFixtureBackup), integrity)
  assert.deepEqual(await pairs(sql.client), corrupted)
}

for (const [mutation, partialRestore] of [
  ['DELETE FROM receipts WHERE operation_id=7', true],
  ["DELETE FROM operations WHERE command_id='sell'", true],
  ["UPDATE operations SET id=123 WHERE command_id='sell'", true],
  ["DELETE FROM expenses WHERE kind='ads' AND sale_id=4", false],
  ["UPDATE expenses SET amount=amount+1 WHERE sale_id=4 AND kind='commission'", false],
  ['UPDATE receipts SET unit_cost=unit_cost-1 WHERE operation_id=7', false],
  ['UPDATE receipts SET unit_cost=unit_cost-1 WHERE operation_id=1', false],
  ['UPDATE sales SET unit_price=unit_price+1 WHERE operation_id=4', false],
  ['UPDATE sales SET listing_id=2 WHERE operation_id=4', false],
  ['UPDATE sales SET listing_id=3 WHERE operation_id=8', true],
  ["UPDATE commands SET canonical_payload='demo:s1' WHERE id='sell'", false],
  ["UPDATE commands SET kind='sale' WHERE id='r1'", true],
  ['UPDATE receipts SET operation_id=123 WHERE operation_id=7', true],
] as const) {
  test(`startup, verification and repair reject: ${mutation}`, async (t) => {
    const db = await fixture(t)
    const input = { ...receipt, date: '2027-01-01' }
    const purchase = await db.record('arrival', { kind: 'receipt', input })
    const order = await db.record('sell', {
      kind: 'sale',
      input: { ...sale, ads: '10000' },
    })
    assert.ok(purchase.ok && purchase.result.id === '7')
    assert.ok(order.ok && order.result.id === '8')
    await db.verify()
    await rejectCorruption(db, mutation, partialRestore)
  })
}

for (const update of ["refusal_date='2026-12-03'", 'shortage=3']) {
  test(`invalid refusal cannot be repaired: ${update}`, async (t) => {
    const db = await fixture(t)
    const input = { ...sale, date: '2026-12-04', quantity: '2' }
    const response = await db.record('declined', { kind: 'sale', input })
    assert.ok(!response.ok && response.error.code === 'insufficient_stock')
    await db.verify()
    await rejectCorruption(db, `UPDATE commands SET ${update} WHERE id='declined'`)
    await assert.rejects(db.record('declined', { kind: 'sale', input }), integrity)
  })
}

for (const mutation of [
  `INSERT INTO operations(command_id,kind,product_id,date,quantity)
    VALUES ('missing','receipt',1,'2027-01-01',999)`,
  `WITH parent AS (
    INSERT INTO commands(id,kind,canonical_payload,outcome)
    VALUES ('orphan-product','receipt','{}','ok') RETURNING id)
  INSERT INTO operations(command_id,kind,product_id,date,quantity)
    SELECT id,'receipt',123,'2027-01-01',1 FROM parent`,
  'INSERT INTO receipts(operation_id,unit_cost) VALUES (123,99999)',
  'INSERT INTO sales(operation_id,listing_id,unit_price) VALUES (123,1,20)',
  `WITH parent AS (
    INSERT INTO commands(id,kind,canonical_payload,outcome)
    VALUES ('orphan-listing','sale','{}','ok') RETURNING id), movement AS (
    INSERT INTO operations(command_id,kind,product_id,date,quantity)
    SELECT id,'sale',1,'2027-01-01',1 FROM parent RETURNING id)
  INSERT INTO sales(operation_id,listing_id,unit_price) SELECT id,123,20 FROM movement`,
  "INSERT INTO listings(product_id,market,sku) VALUES (123,'WB','dangling')",
  "INSERT INTO expenses VALUES (123,'ads',500)",
  'DELETE FROM products WHERE id=2',
  'DELETE FROM listings WHERE id=3',
]) {
  test(`unlinked facts block startup and repair: ${mutation}`, async (t) => {
    const db = await fixture(t)
    await rejectCorruption(db, mutation, true)
  })
}

for (const mutation of [
  'INSERT INTO allocations(sale_id,receipt_id,quantity) VALUES (123,1,1)',
  'INSERT INTO allocations(sale_id,receipt_id,quantity) VALUES (4,123,1)',
]) {
  test(`unlinked facts block startup and repair: ${mutation}`, async (t) => {
    await rejectOrphanAllocation(await fixture(t), mutation)
  })
}

for (const mutation of [
  'UPDATE products SET name=chr(65279) WHERE id=1',
  "INSERT INTO listings(product_id,market,sku) VALUES (2,'WB',chr(65279))",
  "SELECT setval('operations_id_seq',1,false)",
  "SELECT setval('operations_id_seq',3,false)",
  "SELECT setval('products_id_seq',1,true)",
  "SELECT setval('listings_id_seq',9223372036854775807,true)",
]) {
  test(`invalid catalog labels and sequence positions block repair: ${mutation}`, async (t) => {
    await rejectCorruption(await fixture(t), mutation)
  })
}

test('operation kind mismatch blocks startup, verification, backup and rebuild', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  await sql.client.query(`BEGIN; SET LOCAL session_replication_role=replica;
    UPDATE operations SET kind='receipt' WHERE id=6;
    DELETE FROM allocations WHERE sale_id=6;
    COMMIT`)
  const corrupted = await pairs(sql.client)
  assert.equal(corrupted.length, 3)
  await using next = session(db.url)
  await assert.rejects(next.db.initialize(), integrity)
  await assert.rejects(db.verify(), integrity)
  let backedUp = false
  await assert.rejects(
    db.backup(async () => {
      backedUp = true
    }),
    integrity,
  )
  assert.equal(backedUp, false)
  await assert.rejects(db.rebuild(publishFixtureBackup), integrity)
  assert.deepEqual(await pairs(sql.client), corrupted)
})

test('verification does not advance sequences after import, rolled-back sales or empty tables', async (t) => {
  const isolated = await temporaryDatabase()
  t.after(isolated.drop)
  await using next = session(isolated.url)
  const db = next.db
  await db.import(async (client) => {
    await client.query(
      "INSERT INTO products VALUES (1,'A'); INSERT INTO listings VALUES (1,1,'Ozon','A')",
    )
  })
  await db.verify()
  for (const key of ['r1', 'r2', 'r3', 's1', 's2', 's3', '']) {
    const rejected = await db.record(key, { kind: 'receipt', input: receipt })
    assert.ok(!rejected.ok && rejected.error.code === 'invalid_request')
  }
  await db.verify()
  const buy = await db.record('purchase', { kind: 'receipt', input: receipt })
  assert.ok(buy.ok)
  assert.equal(buy.result.id, '1')
  const denied = await db.record('overdraft', { kind: 'sale', input: { ...sale, quantity: '2' } })
  assert.ok(!denied.ok && denied.error.code === 'insufficient_stock')
  await db.verify()
  const sell = await db.record('sale', { kind: 'sale', input: sale })
  assert.ok(sell.ok)
  assert.equal(sell.result.id, '3')
  await db.verify()
})
