import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { TestContext } from 'node:test'

import type { Client } from 'pg'

import { seededSchemaClient } from '../postgres/schema.ts'

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('sale_facts returns one complete row per seeded sale', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await client.query(read('sql/postgres/schema/views.sql'))
  const result = await client.query<(string | null)[]>({
    text: `SELECT id,date::text,product_id,market,sku,quantity,unit_price,commission,logistics,ads
      FROM expim.sale_facts ORDER BY id`,
    rowMode: 'array',
  })
  assert.equal(result.rowCount, 3)
  assert.deepEqual(result.rows[0], [
    '4',
    '2026-12-05',
    '1',
    'Ozon',
    'OZ-A',
    '2',
    '150000',
    '30000',
    '10000',
    '15000',
  ])
})

const changedView = `DROP VIEW expim.sale_facts;
CREATE VIEW expim.sale_facts AS
SELECT o.id,o.date,o.product_id,l.market,l.sku,o.quantity,s.unit_price,
  0::bigint AS commission,0::bigint AS logistics,0::bigint AS ads
FROM expim.operations o
JOIN expim.sales s ON s.operation_id=o.id
JOIN expim.listings l ON l.id=s.listing_id`

const narrowView = `DROP VIEW expim.sale_facts;
CREATE VIEW expim.sale_facts AS SELECT 4::bigint AS id`

async function digest(client: Client, sql: string): Promise<string> {
  const result = await client.query<{ readonly digest: string }>(sql)
  const value = result.rows[0]?.digest
  assert.ok(value)
  return value
}

async function viewColumns(client: Client): Promise<(string | null)[][]> {
  const result = await client.query<(string | null)[]>({
    text: `SELECT column_name,data_type,is_nullable FROM information_schema.columns
      WHERE table_schema='expim' AND table_name='sale_facts' ORDER BY ordinal_position`,
    rowMode: 'array',
  })
  return result.rows
}

test('sale_facts zero fills every missing expense kind', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await client.query(read('sql/postgres/schema/views.sql'))
  await client.query('DELETE FROM expim.expenses WHERE sale_id=4')
  const result = await client.query<(string | null)[]>({
    text: 'SELECT commission,logistics,ads FROM expim.sale_facts WHERE id=4',
    rowMode: 'array',
  })
  assert.deepEqual(result.rows, [['0', '0', '0']])
})

test('schema signature is stable and covers view definitions and columns', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await client.query(read('sql/postgres/schema/views.sql'))
  const signature = read('sql/postgres/maintenance/signature.sql')
  assert.match(signature, /pg_get_viewdef\(oid,\s*true\)/)
  assert.match(signature, /r\.relkind\s+IN\s+\('r',\s*'v'\)/)
  const before = await digest(client, signature)
  const columns = await viewColumns(client)
  assert.equal(await digest(client, signature), before)
  await client.query(changedView)
  assert.deepEqual(await viewColumns(client), columns)
  const changedDefinition = await digest(client, signature)
  assert.notEqual(changedDefinition, before)
  await client.query(narrowView)
  assert.notDeepEqual(await viewColumns(client), columns)
  assert.notEqual(await digest(client, signature), changedDefinition)
})

test('diagnostic sales report only filters and sorts sale_facts', (): void => {
  const report = read('sql/postgres/report-sales.sql')
  assert.match(report, /psql -v report_end=2026-12-07/)
  assert.match(report, /kopecks/)
  assert.match(
    report,
    /SELECT\s+id,\s*date,\s*product_id,\s*market,\s*sku,\s*quantity,\s*unit_price,\s*commission,\s*logistics,\s*ads\s+FROM expim\.sale_facts\s+WHERE date <= :'report_end'::date\s+ORDER BY date, id;/,
  )
  assert.doesNotMatch(report, /\b(?:max|filter|join)\b|\bgroup\s+by\b/i)
})
