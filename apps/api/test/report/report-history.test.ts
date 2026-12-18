import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Client } from 'pg'
import { Pool } from 'pg'

import { fixture } from '../postgres/fixture.ts'
import { connect } from '../ledger/support.ts'
import { ReportQueries } from '../../src/postgres/report/report-queries.ts'
import { ReportHistory } from '../../src/postgres/report/report-history.ts'

async function addHistory(client: Client, lot: string): Promise<void> {
  await client.query(`
    INSERT INTO commands (id,kind,canonical_payload,outcome)
    SELECT 'history-' || n, 'sale', '{}', 'ok' FROM generate_series(1,2051) AS n;
    INSERT INTO operations (id,command_id,kind,product_id,date,quantity)
    SELECT 10000+n, 'history-' || n, 'sale', 1,
      CASE WHEN n = 2051 THEN DATE '2027-01-02' ELSE DATE '2027-01-01' END, 1
    FROM generate_series(1,2051) AS n;
    INSERT INTO sales (operation_id,listing_id,unit_price)
    SELECT 10000+n, 1, 200 FROM generate_series(1,2051) AS n;
  `)
  await client.query(
    'INSERT INTO allocations SELECT 10000+n,$1,1 FROM generate_series(1,2051) AS n',
    [lot],
  )
}

async function readAll(history: ReportHistory): Promise<void> {
  for await (const batch of history.read('2027-01-03')) {
    assert.ok(batch.sales.length)
  }
}

test('sale_facts report history uses the same sale and expenses', async (t) => {
  const db = await fixture(t)
  const pool = new Pool({ connectionString: db.url })
  const client = await pool.connect()
  try {
    await client.query('SET search_path TO expim')
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
    const queries = new ReportQueries(client)
    const current = await queries.sold('2026-12-05')
    const history = queries.history('2026-12-06')
    const batch = await history.next()
    assert.ok(!batch.done)
    assert.deepEqual(batch.value.sales, current)
    assert.deepEqual(
      current.map((row) => [row.id, row.commission, row.logistics, row.ads]),
      [[4n, 30000n, 10000n, 15000n]],
    )
  } finally {
    await client.query('ROLLBACK')
    client.release()
    await pool.end()
  }
})

test('history rejects trailing allocation pages after sales cursor exhaustion', async (t) => {
  const db = await fixture(t)
  const pool = new Pool({ connectionString: db.url })
  const client = await pool.connect()
  try {
    await client.query('SET search_path TO expim')
    await addHistory(client, '1')
    await client.query(`BEGIN; SET LOCAL session_replication_role=replica;
      DELETE FROM listings; COMMIT`)
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
    await assert.rejects(readAll(new ReportHistory(client)), { code: 'integrity_error' })
    const cursors = await client.query(
      "SELECT 1 FROM pg_cursors WHERE name IN ('report_sales','report_allocations')",
    )
    assert.equal(cursors.rowCount, 0)
  } finally {
    await client.query('ROLLBACK')
    client.release()
    await pool.end()
  }
})

test('a short report validates all cursor pages and only returns visible details', async (t) => {
  const db = await fixture(t)
  const receipt = await db.record('history-stock', {
    kind: 'receipt',
    input: { productId: '1', date: '2026-12-08', quantity: '2053', unitCost: '100' },
  })
  assert.ok(receipt.ok)
  await using connection = await connect(db.url)
  // Use the last demo unit on the first synthetic sale before the new lot.
  await addHistory(connection.client, receipt.result.id)
  await connection.client.query('UPDATE allocations SET receipt_id=2 WHERE sale_id=10001')
  const period = { from: '2027-01-02', to: null }
  const short = await db.report(period)
  const full = await db.report({ from: null, to: null })
  assert.deepEqual(short.sales, full.sales.slice(-1))
  assert.deepEqual(short.stock, full.stock)
  assert.equal(short.stock.find((row) => row.productId === '1')?.quantity, '3')
  assert.equal(short.totals.profit, '100')
  await connection.client.query('DELETE FROM allocations WHERE sale_id=12050')
  await assert.rejects(db.report(period), { code: 'integrity_error' })
})
