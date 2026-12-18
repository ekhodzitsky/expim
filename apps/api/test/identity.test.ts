import { test } from 'node:test'
import assert from 'node:assert/strict'

import { fixture } from './postgres/fixture.ts'
import { publishFixtureBackup, all, connect, receipt, sale, session } from './ledger/support.ts'

test('identity persists across connections and differs between databases', async (t) => {
  const first = await fixture(t)
  const other = await fixture(t)
  assert.notEqual(first.id, other.id)
  await using next = session(first.url)
  await next.db.initialize()
  assert.equal(first.id, next.db.id)
  assert.equal((await next.db.report(all)).databaseId, first.id)
})

for (const command of [
  { kind: 'receipt', input: receipt },
  { kind: 'sale', input: { ...sale, productId: '2' } },
] as const) {
  test(`${command.kind} IDs retain int64 precision after reconnect and replay`, async (t) => {
    const db = await fixture(t)
    await using sql = await connect(db.url)
    await sql.client.query("SELECT setval('expim.operations_id_seq',$1,false)", [
      '9007199254740993',
    ])
    const first = await db.record('first', command)
    const second = await db.record('second', command)
    assert.ok(first.ok && second.ok)
    assert.equal(first.result.id, '9007199254740993')
    assert.equal(second.result.id, '9007199254740994')
    await using next = session(db.url)
    await next.db.initialize()
    assert.deepEqual(await next.db.record('first', command), { ...first, replayed: true })
    const report = await next.db.report(all)
    const rows = command.kind === 'sale' ? report.sales : report.receipts
    assert.ok(rows.some((row) => row.id === first.result.id))
    assert.ok(rows.some((row) => row.id === second.result.id))
  })
}

test('replacing the identity invalidates both reads and writes by a running process', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  await sql.client.query('UPDATE ledger_identity SET uuid=gen_random_uuid()')
  await assert.rejects(db.verify(), { code: 'integrity_error' })
  await assert.rejects(db.rebuild(publishFixtureBackup), { code: 'integrity_error' })
  await assert.rejects(db.report(all), { code: 'integrity_error' })
  await assert.rejects(db.record('blocked', { kind: 'receipt', input: receipt }), {
    code: 'integrity_error',
  })
  assert.equal((await sql.client.query("SELECT id FROM commands WHERE id='blocked'")).rowCount, 0)
})

test('a pending writer holds the database identity until it commits', async (t) => {
  const db = await fixture(t)
  await using blocker = await connect(db.url)
  await using other = await connect(db.url)
  await blocker.client.query('BEGIN; SELECT id FROM products WHERE id=1 FOR UPDATE')
  const write = db.record('pending', { kind: 'receipt', input: receipt })
  try {
    // Observe the product lock wait instead of guessing when the writer has read the UUID.
    const waiting = `SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
        AND pg_backend_pid()<>pid AND $1::int=ANY(pg_blocking_pids(pid))`
    const { rows } = await blocker.client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    let blocked = false
    for (let i = 0; i < 100 && !blocked; i++) {
      blocked = !!(await other.client.query(waiting, [rows[0]?.pid])).rowCount
    }
    assert.ok(blocked)
    await assert.rejects(other.client.query('SELECT * FROM ledger_identity FOR UPDATE NOWAIT'), {
      code: '55P03',
    })
  } finally {
    await blocker.client.query('ROLLBACK')
    assert.ok((await write).ok)
  }
})
