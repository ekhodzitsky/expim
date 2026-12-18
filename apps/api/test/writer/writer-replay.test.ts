import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'

import { connect, receipt, sale, session } from '../ledger/support.ts'
import { temporaryDatabase } from '../postgres/fixture.ts'
import type { Saved } from '../../src/domain/types.ts'
import type { Database } from '../../src/postgres/database.ts'

async function importCatalog(db: Database): Promise<void> {
  await db.import(async (client): Promise<void> => {
    await client.query("INSERT INTO products (id,name) VALUES (1,'A')")
    await client.query("INSERT INTO listings (id,product_id,market,sku) VALUES (1,1,'Ozon','A')")
  })
}

async function replay(db: Database, key: string, expected: Saved): Promise<void> {
  const input = expected.result.kind === 'sale' ? sale : receipt
  const command = { kind: expected.result.kind, input }
  assert.deepEqual(await db.record(key, command), { ...expected, replayed: true })
}

test('globally numbered writes survive replay and refused sales save no operation', async (t: TestContext): Promise<void> => {
  const isolated = await temporaryDatabase()
  t.after(isolated.drop)
  await using database = session(isolated.url)
  const db = database.db
  await importCatalog(db)

  const purchase = await db.record('purchase', { kind: 'receipt', input: receipt })
  assert.ok(purchase.ok && !purchase.replayed)
  assert.equal(purchase.result.id, '1')
  const order = await db.record('order', { kind: 'sale', input: sale })
  assert.ok(order.ok && !order.replayed)
  assert.equal(order.result.id, '2')
  await replay(db, 'purchase', purchase)
  await replay(db, 'order', order)

  const denied = await db.record('denied', {
    kind: 'sale',
    input: { ...sale, quantity: '2' },
  })
  assert.ok(!denied.ok && denied.error.code === 'insufficient_stock')
  await using sql = await connect(db.url)
  const operations = await sql.client.query('SELECT id,command_id,kind FROM operations ORDER BY id')
  assert.deepEqual(operations.rows, [
    { id: '1', command_id: 'purchase', kind: 'receipt' },
    { id: '2', command_id: 'order', kind: 'sale' },
  ])
  assert.equal(
    (await sql.client.query("SELECT 1 FROM operations WHERE command_id='denied'")).rowCount,
    0,
  )
})
