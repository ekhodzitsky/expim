import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { TestContext } from 'node:test'

import type { PoolClient } from 'pg'

import { SQL } from '../../src/postgres/constants.ts'
import { LedgerSchema } from '../../src/postgres/maintenance/ledger-schema.ts'
import { pooledClient } from '../postgres/pool.ts'

const invalidSequences = (): string =>
  readFileSync(
    new URL('../../sql/postgres/maintenance/operation-sequence.sql', import.meta.url),
    'utf8',
  )

const corruptions = [
  ['products increment', 'ALTER SEQUENCE expim.products_id_seq INCREMENT BY 2'],
  ['products behind table', "SELECT setval('expim.products_id_seq',1,true)"],
  ['listings cycle', 'ALTER SEQUENCE expim.listings_id_seq CYCLE'],
  ['listings uncalled at table maximum', "SELECT setval('expim.listings_id_seq',3,false)"],
  ['operations cache', 'ALTER SEQUENCE expim.operations_id_seq CACHE 2'],
  ['operations uncalled at table maximum', "SELECT setval('expim.operations_id_seq',6,false)"],
  [
    'operations called at sequence maximum',
    "SELECT setval('expim.operations_id_seq',9223372036854775807,true)",
  ],
] as const

async function open(client: PoolClient, maintenance: boolean = false): Promise<void> {
  await client.query('BEGIN')
  await client.query('SET LOCAL search_path TO expim')
  await new LedgerSchema(client).open()
  if (maintenance) await client.query(SQL.maintenance)
  await client.query('COMMIT')
}

test('sequence validation detects corrupt settings and positions', async (t: TestContext): Promise<void> => {
  const client = await pooledClient(t)
  await open(client)
  assert.equal((await client.query(invalidSequences())).rowCount, 0)
  for (const [name, mutation] of corruptions) {
    await t.test(name, async (): Promise<void> => {
      await client.query('BEGIN')
      try {
        await client.query(mutation)
        assert.equal((await client.query(invalidSequences())).rowCount, 1)
      } finally {
        await client.query('ROLLBACK')
      }
      await LedgerSchema.resetSequences(client)
      assert.equal((await client.query(invalidSequences())).rowCount, 0)
    })
  }
})

test('sequence reset restores uncalled initial positions on empty tables', async (t: TestContext): Promise<void> => {
  const client = await pooledClient(t)
  await open(client)
  await client.query(`TRUNCATE expim.products,expim.listings,expim.commands,
    expim.operations,expim.receipts,expim.sales,expim.expenses,expim.allocations CASCADE`)
  await LedgerSchema.resetSequences(client)
  assert.equal((await client.query(invalidSequences())).rowCount, 0)
  const positions = await client.query(`SELECT position,name,last_value,is_called FROM (
    SELECT 1 AS position,'products' AS name,last_value::text,is_called FROM expim.products_id_seq
    UNION ALL
    SELECT 2,'listings',last_value::text,is_called FROM expim.listings_id_seq
    UNION ALL
    SELECT 3,'operations',last_value::text,is_called FROM expim.operations_id_seq
  ) AS positions ORDER BY position`)
  assert.deepEqual(positions.rows, [
    { position: 1, name: 'products', last_value: '1', is_called: false },
    { position: 2, name: 'listings', last_value: '1', is_called: false },
    { position: 3, name: 'operations', last_value: '1', is_called: false },
  ])
  const first = await client.query("SELECT nextval('expim.operations_id_seq')::text AS id")
  assert.deepEqual(first.rows, [{ id: '1' }])
  assert.equal((await client.query(invalidSequences())).rowCount, 0)
})

test('maintenance locks execute against the ledger', async (t: TestContext): Promise<void> => {
  const client = await pooledClient(t)
  await open(client, true)
  const result = await client.query<{ readonly operations: string }>(
    'SELECT count(*) AS operations FROM expim.operations',
  )
  assert.deepEqual(result.rows, [{ operations: '6' }])
})
