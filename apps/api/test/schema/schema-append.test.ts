import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'

import type { PoolClient } from 'pg'

import { Fifo } from '../../src/domain/fifo.ts'
import { AllocationStore } from '../../src/postgres/write/allocation-store.ts'
import { APPEND_ANCHOR, APPEND_LOTS } from '../../src/postgres/write/write-constants.ts'
import type { AppendAnchor, AppendLot, LotPosition } from '../../src/postgres/write/write-types.ts'
import { seededSchemaPoolClient } from '../postgres/schema.ts'

async function anchor(client: PoolClient): Promise<AppendAnchor | undefined> {
  const result = await client.query<AppendAnchor>(APPEND_ANCHOR, [1n, 999n])
  return result.rows[0]
}

async function lots(
  client: PoolClient,
  position: LotPosition,
  limit: number = 64,
): Promise<AppendLot[]> {
  const result = await client.query<AppendLot>(APPEND_LOTS, [1n, position.date, position.id, limit])
  return result.rows
}

async function productAllocations(client: PoolClient) {
  const result = await client.query<{
    readonly sale_id: string
    readonly receipt_id: string
    readonly quantity: string
  }>(`SELECT sale_id,receipt_id,quantity
    FROM expim.allocations WHERE sale_id IN (4,5) ORDER BY sale_id,receipt_id`)
  return result.rows
}

test('append anchor reads sale 5 and receipt 2 from operations', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaPoolClient(t)
  assert.deepEqual(await anchor(client), {
    receipt_date: '2026-12-03',
    sale_date: '2026-12-06',
    sale_quantity: '1',
    allocated: '1',
    links_valid: true,
    anchor_id: '2',
    anchor_date: '2026-12-03',
  })
})

test('append lots returns text output after the date and id cursor', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaPoolClient(t)
  const rows = await lots(client, { date: '2026-12-03', id: 1n })
  assert.deepEqual(rows, [
    {
      id: '2',
      date: '2026-12-03',
      quantity: '3',
      used: '2',
      links_valid: true,
    },
  ])
})

test('append anchor rejects a wrong-product receipt allocation', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaPoolClient(t)
  await client.query('UPDATE expim.allocations SET receipt_id=3 WHERE sale_id=5')
  const row = await anchor(client)
  assert.equal(row?.allocated, '1')
  assert.equal(row?.links_valid, false)
  assert.equal(row?.anchor_id, '3')
})

test('append lots rejects a wrong-product sale allocation', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaPoolClient(t)
  await client.query('INSERT INTO expim.allocations VALUES (6,2,1)')
  const rows = await lots(client, { date: '2026-12-03', id: 1n })
  assert.equal(rows[0]?.used, '3')
  assert.equal(rows[0]?.links_valid, false)
})

test('append lots pages deterministically and honors the limit', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaPoolClient(t)
  await client.query(`BEGIN;
    INSERT INTO expim.commands (id,kind,canonical_payload,outcome) VALUES
      ('r7','receipt','demo:r7','ok'),('r8','receipt','demo:r8','ok');
    INSERT INTO expim.operations (id,command_id,kind,product_id,date,quantity) VALUES
      (7,'r7','receipt',1,'2026-12-04',1),(8,'r8','receipt',1,'2026-12-04',2);
    INSERT INTO expim.receipts VALUES (7,90000),(8,90000);
    COMMIT`)
  const first = await lots(client, { date: '2026-12-03', id: 1n }, 2)
  assert.deepEqual(
    first.map(({ id, date }) => ({ id, date })),
    [
      { id: '2', date: '2026-12-03' },
      { id: '7', date: '2026-12-04' },
    ],
  )
  const second = await lots(client, { date: '2026-12-04', id: 7n }, 2)
  assert.deepEqual(second, [
    { id: '8', date: '2026-12-04', quantity: '2', used: '0', links_valid: true },
  ])
})

test('AllocationStore appends a later sale without replaying unchanged sales', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaPoolClient(t)
  const store = new AllocationStore(client)
  await client.query('BEGIN')
  await client.query('DELETE FROM expim.allocations WHERE sale_id=4 AND receipt_id=2')
  await client.query(`INSERT INTO expim.commands (id,kind,canonical_payload,outcome)
    VALUES ('s7','sale','demo:s7','ok');
    INSERT INTO expim.operations (id,command_id,kind,product_id,date,quantity)
    VALUES (7,'s7','sale',1,'2026-12-08',1);
    INSERT INTO expim.sales VALUES (7,1,150000)`)
  await store.refresh(1n, { id: Fifo.saleMovementId(7n), date: '2026-12-08', quantity: 1n })
  await client.query('COMMIT')
  const result = await client.query(
    'SELECT sale_id,receipt_id,quantity FROM expim.allocations WHERE sale_id=7',
  )
  assert.deepEqual(result.rows, [{ sale_id: '7', receipt_id: '2', quantity: '1' }])
  const unchanged = await client.query(
    'SELECT sale_id,receipt_id,quantity FROM expim.allocations WHERE sale_id=4',
  )
  assert.deepEqual(unchanged.rows, [{ sale_id: '4', receipt_id: '1', quantity: '1' }])
  await assert.rejects(store.verify())
  await store.rebuild()
  await store.verify()
})

test('AllocationStore replays, verifies and rebuilds unified history', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaPoolClient(t)
  const store = new AllocationStore(client)
  await client.query(`BEGIN;
    INSERT INTO expim.commands (id,kind,canonical_payload,outcome)
    VALUES ('r7','receipt','demo:r7','ok');
    INSERT INTO expim.operations (id,command_id,kind,product_id,date,quantity)
    VALUES (7,'r7','receipt',1,'2026-12-02',1);
    INSERT INTO expim.receipts VALUES (7,90000);
    DELETE FROM expim.allocations WHERE sale_id=4 AND receipt_id=2;
    COMMIT`)
  const expected = [
    { sale_id: '4', receipt_id: '1', quantity: '1' },
    { sale_id: '4', receipt_id: '7', quantity: '1' },
    { sale_id: '5', receipt_id: '2', quantity: '1' },
  ]
  await store.refresh(1n)
  assert.deepEqual(await productAllocations(client), expected)
  await store.verify()
  await client.query('UPDATE expim.allocations SET receipt_id=3 WHERE sale_id=5')
  await assert.rejects(store.verify())
  await store.rebuild()
  assert.deepEqual(await productAllocations(client), expected)
  await store.verify()
})
