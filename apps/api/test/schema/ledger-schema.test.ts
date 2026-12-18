import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { TestContext } from 'node:test'

import type { PoolClient } from 'pg'

import { LedgerSchema } from '../../src/postgres/maintenance/ledger-schema.ts'
import { pooledClient } from '../postgres/pool.ts'

const invalidSequences = (): string =>
  readFileSync(
    new URL('../../sql/postgres/maintenance/operation-sequence.sql', import.meta.url),
    'utf8',
  )

async function open(client: PoolClient): Promise<void> {
  await client.query('BEGIN')
  await client.query('SET LOCAL search_path TO expim')
  await new LedgerSchema(client).open()
  await client.query('COMMIT')
}

async function snapshot(client: PoolClient) {
  const marker = await client.query<{ readonly marker: string }>(
    "SELECT obj_description('expim'::regnamespace,'pg_namespace') AS marker",
  )
  const operations = await client.query(
    'SELECT id,command_id,kind FROM expim.operations ORDER BY id',
  )
  return { marker: marker.rows[0]?.marker, operations: operations.rows }
}

const demoOperations = [
  { id: '1', command_id: 'r1', kind: 'receipt' },
  { id: '2', command_id: 'r2', kind: 'receipt' },
  { id: '3', command_id: 'r3', kind: 'receipt' },
  { id: '4', command_id: 's1', kind: 'sale' },
  { id: '5', command_id: 's2', kind: 'sale' },
  { id: '6', command_id: 's3', kind: 'sale' },
]

test('LedgerSchema opens and reopens the seeded schema', async (t: TestContext): Promise<void> => {
  const client = await pooledClient(t)
  await open(client)
  const initial = await snapshot(client)
  assert.deepEqual(initial.operations, demoOperations)
  assert.ok(initial.marker)
  assert.match(initial.marker, /^EXPIM PostgreSQL 0.1.0 [a-f0-9]{64}$/)
  const next = await client.query<{ readonly next: string }>(
    "SELECT nextval('expim.operations_id_seq')::text AS next",
  )
  assert.deepEqual(next.rows, [{ next: '7' }])
  assert.equal((await client.query(invalidSequences())).rowCount, 0)
  await open(client)
  assert.deepEqual(await snapshot(client), initial)
})

test('LedgerSchema detects and repairs an invalid operations sequence', async (t: TestContext): Promise<void> => {
  const client = await pooledClient(t)
  await open(client)
  await client.query("SELECT setval('expim.operations_id_seq',5,true)")
  assert.equal((await client.query(invalidSequences())).rowCount, 1)
  await LedgerSchema.resetSequences(client)
  assert.equal((await client.query(invalidSequences())).rowCount, 0)
  const restored = await client.query<{ readonly last_value: string; readonly is_called: boolean }>(
    'SELECT last_value::text,is_called FROM expim.operations_id_seq',
  )
  assert.deepEqual(restored.rows, [{ last_value: '6', is_called: true }])
})
