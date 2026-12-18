import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Client } from 'pg'

import { fixture } from '../postgres/fixture.ts'
import { all, connect } from '../ledger/support.ts'

const history = { from: '2026-12-08', to: null } as const
const past = { from: null, to: '2026-12-06' } as const

async function corrupt(client: Client, mutation: string): Promise<void> {
  await client.query(`BEGIN; SET LOCAL session_replication_role=replica;
    ${mutation}; COMMIT`)
}

for (const [name, mutation] of [
  ['a sale with a listing but no operation', 'DELETE FROM operations WHERE id=6'],
  ['an orphan receipt without an operation', 'INSERT INTO receipts VALUES (999,100)'],
] as const) {
  test(`${name} fails full, narrow and historical reports`, async (t) => {
    const db = await fixture(t)
    await using sql = await connect(db.url)
    await corrupt(sql.client, mutation)
    for (const period of [all, history, past]) {
      await assert.rejects(db.report(period), { code: 'integrity_error' })
    }
  })
}

test('a sale operation without sales detail fails reports through its cutoff', async (t) => {
  const db = await fixture(t)
  const expected = await db.report(past)
  await using sql = await connect(db.url)
  await corrupt(sql.client, 'DELETE FROM sales WHERE operation_id=6')
  assert.deepEqual(await db.report(past), expected)
  for (const period of [all, history]) {
    await assert.rejects(db.report(period), { code: 'integrity_error' })
  }
})

test('a future allocation with a missing receipt honors the report cutoff', async (t) => {
  const db = await fixture(t)
  const expected = await db.report(past)
  await using sql = await connect(db.url)
  await corrupt(sql.client, 'INSERT INTO allocations VALUES (6,999,1)')
  assert.deepEqual(await db.report(past), expected)
  for (const period of [all, history]) {
    await assert.rejects(db.report(period), { code: 'integrity_error' })
  }
})
for (const [name, mutation] of [
  ['a missing command', "DELETE FROM commands WHERE id='s3'"],
  [
    'a refused command with an operation',
    "UPDATE commands SET outcome='refused',refusal_date='2026-12-07',shortage=1 WHERE id='s3'",
  ],
] as const) {
  test(`${name} is rejected only through the operation cutoff`, async (t) => {
    const db = await fixture(t)
    const expected = await db.report(past)
    await using sql = await connect(db.url)
    await corrupt(sql.client, mutation)
    assert.deepEqual(await db.report(past), expected)
    for (const period of [all, history]) {
      await assert.rejects(db.report(period), { code: 'integrity_error' })
    }
  })
}

test('an operation cannot be both a receipt and a sale', async (t) => {
  const db = await fixture(t)
  const expected = await db.report(past)
  await using sql = await connect(db.url)
  await corrupt(
    sql.client,
    "UPDATE operations SET kind='receipt' WHERE id=6; INSERT INTO receipts VALUES (6,60000)",
  )
  assert.deepEqual(await db.report(past), expected)
  const visible = { from: '2026-12-07', to: '2026-12-07' }
  for (const period of [all, history, visible]) {
    await assert.rejects(db.report(period), { code: 'integrity_error' })
  }
})

test('a future missing listing does not block an unaffected historical report', async (t) => {
  const db = await fixture(t)
  const expected = await db.report(past)
  await using sql = await connect(db.url)
  await corrupt(
    sql.client,
    'DELETE FROM allocations WHERE sale_id=6; DELETE FROM listings WHERE id=3',
  )
  const actual = await db.report(past)
  assert.deepEqual({ ...actual, products: expected.products }, expected)
  assert.deepEqual(actual.products[1]?.markets, [])
  await assert.rejects(db.report(all), { code: 'integrity_error' })
})
