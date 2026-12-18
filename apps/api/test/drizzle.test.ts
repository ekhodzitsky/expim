import assert from 'node:assert/strict'
import { test } from 'node:test'

import { getViewSelectedFields, is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'

import { LedgerSchema } from '../src/postgres/maintenance/ledger-schema.ts'
import * as schema from '../src/postgres/schema.ts'

import { all, connect, receipt, sale } from './ledger/support.ts'
import { fixture } from './postgres/fixture.ts'

function isPgTable(value: unknown): value is PgTable {
  return is(value, PgTable)
}

test('Drizzle mirrors every application table and its PostgreSQL columns', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  const { rows } = await sql.client.query<string[]>({
    text: `SELECT c.table_name,c.column_name,c.data_type,c.is_nullable
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema=c.table_schema
        AND t.table_name=c.table_name
      WHERE c.table_schema='expim' AND t.table_type='BASE TABLE'
      ORDER BY c.table_name COLLATE "C",c.ordinal_position`,
    rowMode: 'array',
  })
  const exports: unknown[] = Object.values(schema)
  const models = exports.filter(isPgTable).map(getTableConfig)
  const expected = models
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(({ name, columns }) =>
      columns.map((column) => [
        name,
        column.name,
        column.getSQLType(),
        column.notNull ? 'NO' : 'YES',
      ]),
    )
  assert.deepEqual(rows, expected)
})

test('Drizzle mirrors physical sale_facts view column names and types', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  const { rows } = await sql.client.query<string[]>({
    text: `SELECT column_name,data_type FROM information_schema.columns
      WHERE table_schema='expim' AND table_name='sale_facts' ORDER BY ordinal_position`,
    rowMode: 'array',
  })
  const expected = Object.values(getViewSelectedFields(schema.saleFacts)).map((column) => [
    column.name,
    column.getSQLType(),
  ])
  assert.deepEqual(rows, expected)
})

test('a product ID above Number.MAX_SAFE_INTEGER survives receipt, sale and report', async (t) => {
  const db = await fixture(t)
  const productId = '9007199254740993'
  await using sql = await connect(db.url)
  await sql.client.query("INSERT INTO products VALUES ($1,'Товар В')", [productId])
  await sql.client.query("INSERT INTO listings VALUES ($1,$1,'Ozon','large-id')", [productId])
  await LedgerSchema.resetSequences(sql.client)
  assert.ok((await db.record('arrival', { kind: 'receipt', input: { ...receipt, productId } })).ok)
  assert.ok((await db.record('sale', { kind: 'sale', input: { ...sale, productId } })).ok)
  const report = await db.report(all)
  assert.ok(report.receipts.some((row) => row.productId === productId))
  assert.equal(report.sales.at(-1)?.productId, productId)
  await db.verify()
})
