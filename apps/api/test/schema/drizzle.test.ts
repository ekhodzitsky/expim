import assert from 'node:assert/strict'
import { test } from 'node:test'

import { getViewSelectedFields, is } from 'drizzle-orm'
import { getTableConfig, getViewConfig, isPgView, PgTable } from 'drizzle-orm/pg-core'

import * as schema from '../../src/postgres/schema.ts'

function isPgTable(value: unknown): value is PgTable {
  return is(value, PgTable)
}

const models: unknown[] = Object.values(schema)
const tables = models.filter(isPgTable).map(getTableConfig)
const expectedTables = [
  'allocations',
  'commands',
  'expenses',
  'ledger_identity',
  'listings',
  'operations',
  'products',
  'receipts',
  'sales',
]

test('Drizzle schema exposes exactly the application tables', (): void => {
  assert.deepEqual(tables.map(({ name }) => name).sort(), expectedTables)
  assert.equal(models.filter(isPgView).length, 1)
})

test('Drizzle schema models common operations and subtype-only facts', (): void => {
  const columns = new Map(
    tables.map((table) => [table.name, table.columns.map(({ name }) => name)]),
  )
  assert.deepEqual(columns.get('operations'), [
    'id',
    'command_id',
    'kind',
    'product_id',
    'date',
    'quantity',
  ])
  assert.deepEqual(columns.get('receipts'), ['operation_id', 'unit_cost'])
  assert.deepEqual(columns.get('sales'), ['operation_id', 'listing_id', 'unit_price'])
})

test('Drizzle schema exposes sale_facts as an existing non-null view', (): void => {
  const view = models.find(isPgView)
  assert.ok(view)
  const config = getViewConfig(view)
  assert.equal(config.name, 'sale_facts')
  assert.equal(config.isExisting, true)
  const columns = Object.values(getViewSelectedFields(schema.saleFacts)).map((column) => ({
    name: column.name,
    type: column.getSQLType(),
    notNull: column.notNull,
  }))
  assert.deepEqual(columns, [
    { name: 'id', type: 'bigint', notNull: true },
    { name: 'date', type: 'date', notNull: true },
    { name: 'product_id', type: 'bigint', notNull: true },
    { name: 'market', type: 'text', notNull: true },
    { name: 'sku', type: 'text', notNull: true },
    { name: 'quantity', type: 'bigint', notNull: true },
    { name: 'unit_price', type: 'bigint', notNull: true },
    { name: 'commission', type: 'bigint', notNull: true },
    { name: 'logistics', type: 'bigint', notNull: true },
    { name: 'ads', type: 'bigint', notNull: true },
  ])
})
