import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

import type { Client } from 'pg'

import { StorageError } from '../src/postgres/storage-error.ts'
import { CommandInput } from '../src/domain/command-input.ts'

import { fixture } from './postgres/fixture.ts'
import { publishFixtureBackup, all, connect, receipt, session } from './ledger/support.ts'

for (const [placement, period] of [
  ['prior', { from: '2026-12-08', to: null }],
  ['visible', { from: '2026-12-07', to: '2026-12-07' }],
] as const) {
  test(`a missing listing cannot hide a ${placement} sale from the report`, async (t) => {
    const db = await fixture(t)
    await using sql = await connect(db.url)
    await sql.client.query(`BEGIN; SET LOCAL session_replication_role=replica;
      DELETE FROM allocations WHERE sale_id=6;
      DELETE FROM listings WHERE id=3;
      COMMIT`)
    assert.equal((await sql.client.query('SELECT 1 FROM operations WHERE id=6')).rowCount, 1)
    assert.equal((await sql.client.query('SELECT 1 FROM sale_facts WHERE id=6')).rowCount, 0)
    await assert.rejects(db.report(period), { code: 'integrity_error' })
  })
}

test('reports reject extra allocations with missing receipts inside and before the period', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  await sql.client.query(`BEGIN; SET LOCAL session_replication_role=replica;
    INSERT INTO allocations VALUES (4,999,1);
    COMMIT`)
  for (const period of [all, { from: '2026-12-08', to: null }]) {
    await assert.rejects(db.report(period), { code: 'integrity_error' })
  }
})

test('repair rejects confirmation for a different snapshot before changing FIFO', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  await sql.client.query('DELETE FROM allocations WHERE sale_id=4')
  await assert.rejects(
    db.rebuild(async (snapshot) => publishFixtureBackup({ ...snapshot, token: 'stale' })),
    { code: 'integrity_error' },
  )
  assert.equal((await sql.client.query('SELECT 1 FROM allocations WHERE sale_id=4')).rowCount, 0)
  await db.rebuild(publishFixtureBackup)
  await db.verify()
})

for (const mutation of [
  'DELETE FROM allocations WHERE sale_id=4 AND receipt_id=2',
  'DELETE FROM allocations WHERE sale_id=4',
  'UPDATE allocations SET quantity=2 WHERE sale_id=4 AND receipt_id=1',
  'DELETE FROM allocations WHERE sale_id IN (4,5); INSERT INTO allocations VALUES (4,2,2),(5,1,1)',
  'UPDATE allocations SET receipt_id=3 WHERE receipt_id=1',
  'DELETE FROM allocations',
]) {
  test(`reject inconsistent history and rebuild: ${mutation}`, async (t) => {
    const db = await fixture(t)
    const original = await db.report(all)
    await using sql = await connect(db.url)
    await sql.client.query(mutation)
    const integrity = (err: unknown) =>
      err instanceof StorageError && err.code === 'integrity_error'
    await assert.rejects(db.report({ from: '2026-12-06', to: null }), integrity)
    await assert.rejects(db.verify(), integrity)
    await using next = session(db.url)
    await assert.rejects(next.db.initialize(), integrity)
    await db.rebuild(publishFixtureBackup)
    await db.rebuild(publishFixtureBackup)
    await db.verify()
    assert.deepEqual(await db.report(all), original)
  })
}

// Observe a reader waiting for this transaction, not a timing-dependent sleep.
async function waitForReader(client: Client) {
  const blocked = `SELECT 1 FROM pg_locks WHERE NOT granted
    AND relation='expim.receipts'::regclass
    AND database=(SELECT oid FROM pg_database WHERE datname=current_database())
    AND mode='AccessShareLock'`
  for (let i = 0; i < 100; i++) {
    if ((await client.query(blocked)).rowCount) return
    await delay(5)
  }
  assert.fail('report never reached the receipts query')
}

async function commitArrival(client: Client) {
  await waitForReader(client)
  await client.query(
    "INSERT INTO commands(id,kind,canonical_payload,outcome) VALUES ('arrival','receipt',$1,'ok')",
    [CommandInput.canonicalPayload(receipt)],
  )
  await client.query(`
    INSERT INTO operations(command_id,kind,product_id,date,quantity)
    VALUES ('arrival','receipt',1,'2026-12-02',1);
    INSERT INTO receipts(operation_id,unit_cost)
    SELECT id,90000 FROM operations WHERE command_id='arrival';
    UPDATE allocations SET receipt_id=(SELECT id FROM operations WHERE command_id='arrival')
      WHERE sale_id=4 AND receipt_id=2;
    COMMIT`)
  const inserted = await client.query<{ readonly id: string }>(
    'SELECT id FROM operations WHERE command_id=$1',
    ['arrival'],
  )
  assert.equal(inserted.rows[0]?.id, '7')
}

test('a concurrent backdated receipt changes only the next snapshot', async (t) => {
  const db = await fixture(t)
  const original = await db.report(all)
  await using writer = await connect(db.url)
  // Block the receipts query after the report has already acquired its snapshot.
  await writer.client.query('BEGIN; LOCK TABLE receipts IN ACCESS EXCLUSIVE MODE')
  const [snapshot] = await Promise.all([db.report(all), commitArrival(writer.client)])
  assert.deepEqual(snapshot, original)
  const next = await db.report(all)
  assert.equal(next.totals.profit, '171000')
  assert.equal(next.stockValue, '380000')
  assert.deepEqual(
    next.sales[0]?.allocations.map((a) => a.value),
    ['80000', '90000'],
  )
  await db.verify()
})

test('verification finds links missing their sale and rebuild preserves them', async (t) => {
  const db = await fixture(t)
  const before = await db.report(all)
  await using sql = await connect(db.url)
  // Simulate a partial restore with temporarily disabled foreign key checks.
  await sql.client.query(`BEGIN; SET LOCAL session_replication_role=replica;
    INSERT INTO allocations VALUES (999,1,1); COMMIT`)
  for (const period of [all, { from: '2026-12-08', to: null }, { from: null, to: '2026-12-06' }]) {
    await assert.rejects(db.report(period), { code: 'integrity_error' })
  }
  await assert.rejects(db.verify(), { code: 'integrity_error' })
  await assert.rejects(db.rebuild(publishFixtureBackup), { code: 'integrity_error' })
  assert.equal((await sql.client.query('SELECT 1 FROM allocations WHERE sale_id=999')).rowCount, 1)
  await sql.client.query('DELETE FROM allocations WHERE sale_id=999')
  await db.rebuild(publishFixtureBackup)
  assert.equal((await sql.client.query('SELECT 1 FROM allocations WHERE sale_id=999')).rowCount, 0)
  assert.deepEqual(await db.report(all), before)
})
