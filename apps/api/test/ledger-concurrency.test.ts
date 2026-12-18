import { test } from 'node:test'
import assert from 'node:assert/strict'

import type { BackupSnapshot } from '../src/postgres/types.ts'
import { Transactions } from '../src/postgres/transactions.ts'
import { StorageError } from '../src/postgres/storage-error.ts'

import { fixture } from './postgres/fixture.ts'
import { publishFixtureBackup, all, connect, sale, session } from './ledger/support.ts'

const order = { kind: 'sale', input: sale } as const

test('two independent sessions can sell the last unit only once', async (t) => {
  const db = await fixture(t)
  await using other = session(db.url)
  await other.db.initialize()
  const results = await Promise.all([db.record('first', order), other.db.record('second', order)])
  const statuses = results.map((r) => (r.ok ? 'saved' : r.error.code))
  assert.deepEqual(statuses.sort(), ['insufficient_stock', 'saved'])
  assert.equal((await db.report(all)).sales.length, 4)
  await db.verify()
})

for (const sameProduct of [true, false]) {
  test(`concurrent writes serialize the same key across products: ${!sameProduct}`, async (t) => {
    const db = await fixture(t)
    await using other = session(db.url)
    await other.db.initialize()
    const input = sameProduct ? sale : { ...sale, productId: '2' }
    const results = await Promise.all([
      db.record('shared', order),
      other.db.record('shared', { kind: 'sale', input }),
    ])
    const statuses = results.map((r) => (r.ok ? (r.replayed ? 'replayed' : 'saved') : r.error.code))
    assert.deepEqual(statuses.sort(), [sameProduct ? 'replayed' : 'key_conflict', 'saved'])
    if (results[0].ok && results[1].ok) assert.deepEqual(results[0].result, results[1].result)
    assert.equal((await db.report(all)).sales.length, 4)
    await db.verify()
  })
}

for (const action of ['record', 'rebuild']) {
  test(`${action} times out on a held row lock without consuming a key`, async (t) => {
    const db = await fixture(t)
    await using lock = await connect(db.url)
    await lock.client.query('BEGIN; SELECT id FROM products WHERE id=1 FOR UPDATE')
    try {
      const blocked =
        action === 'record' ? db.record('pending', order) : db.rebuild(publishFixtureBackup)
      await assert.rejects(
        blocked,
        (error) => error instanceof StorageError && error.code === 'busy',
      )
    } finally {
      await lock.client.query('ROLLBACK')
    }
    await db.verify()
    const result = await db.record('pending', order)
    assert.ok(result.ok && !result.replayed)
  })
}

test('invalid input is rejected without waiting for a database lock', async (t) => {
  const db = await fixture(t)
  await using lock = await connect(db.url)
  await lock.client.query('BEGIN; LOCK TABLE ledger_identity IN ACCESS EXCLUSIVE MODE')
  try {
    const rejected = await db.record('invalid', {
      kind: 'sale',
      input: { ...sale, quantity: '01' },
    })
    assert.ok(!rejected.ok && rejected.error.code === 'invalid_field')
  } finally {
    await lock.client.query('ROLLBACK')
  }
})

test('a disconnect during repair discards the client and the next request can reconnect', async (t) => {
  const db = await fixture(t)
  const before = await db.report(all)
  await using monitor = await connect(db.url)
  // Target only this fixture's repair transaction, after it has taken the maintenance lock.
  const disconnect = async (snapshot: BackupSnapshot) => {
    const result = await monitor.client.query(`SELECT pg_terminate_backend(pid,1000) AS stopped
      FROM pg_locks WHERE database=(SELECT oid FROM pg_database WHERE datname=current_database())
      AND relation='expim.allocations'::regclass AND mode='ShareRowExclusiveLock' AND granted`)
    assert.deepEqual(result.rows, [{ stopped: true }])
    return publishFixtureBackup(snapshot)
  }
  await assert.rejects(db.rebuild(disconnect), (error) => !(error instanceof assert.AssertionError))
  assert.deepEqual(await db.report(all), before)
  await db.verify()
})

test('a transaction reports failure when PostgreSQL rolls back at commit', async (t) => {
  const db = await fixture(t)
  const transactions = new Transactions(db.url)
  try {
    await assert.rejects(
      transactions.write(async (client) => {
        await client.query("INSERT INTO products(name) VALUES ('Transient')")
        await assert.rejects(client.query("INSERT INTO products(name) VALUES ('')"))
        return true
      }),
      /фиксацию/,
    )
    assert.equal((await db.report(all)).products.length, 2)
  } finally {
    await transactions.close()
  }
})

test('repair blocks movement row locks before changing allocations', async (t) => {
  const db = await fixture(t)
  await using writer = await connect(db.url)
  await db.rebuild(async (snapshot) => {
    await writer.client.query('BEGIN')
    try {
      await assert.rejects(writer.client.query('LOCK TABLE products IN ROW SHARE MODE NOWAIT'), {
        code: '55P03',
      })
    } finally {
      await writer.client.query('ROLLBACK')
    }
    return publishFixtureBackup(snapshot)
  })
})
