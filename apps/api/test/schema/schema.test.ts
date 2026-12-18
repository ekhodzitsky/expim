import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'

import type { Client } from 'pg'

import { seededSchemaClient as seededClient } from '../postgres/schema.ts'

const products = [
  ['1', 'Товар А'],
  ['2', 'Товар Б'],
] as const
const listings = [
  ['1', '1', 'Ozon', 'OZ-A'],
  ['2', '1', 'WB', 'WB-A'],
  ['3', '2', 'Ozon', 'OZ-B'],
] as const
const commands = [
  ['r1', 'receipt', 'demo:r1', 'ok', null, null],
  ['r2', 'receipt', 'demo:r2', 'ok', null, null],
  ['r3', 'receipt', 'demo:r3', 'ok', null, null],
  ['s1', 'sale', 'demo:s1', 'ok', null, null],
  ['s2', 'sale', 'demo:s2', 'ok', null, null],
  ['s3', 'sale', 'demo:s3', 'ok', null, null],
] as const
const operations = [
  ['1', 'r1', 'receipt', '1', '2026-12-01', '1'],
  ['2', 'r2', 'receipt', '1', '2026-12-03', '3'],
  ['3', 'r3', 'receipt', '2', '2026-12-04', '5'],
  ['4', 's1', 'sale', '1', '2026-12-05', '2'],
  ['5', 's2', 'sale', '1', '2026-12-06', '1'],
  ['6', 's3', 'sale', '2', '2026-12-07', '2'],
] as const
const receipts = [
  ['1', '80000'],
  ['2', '100000'],
  ['3', '60000'],
] as const
const sales = [
  ['4', '1', '150000'],
  ['5', '2', '150000'],
  ['6', '3', '120000'],
] as const
const expenses = [
  ['4', 'ads', '15000'],
  ['4', 'commission', '30000'],
  ['4', 'logistics', '10000'],
  ['5', 'ads', '10000'],
  ['5', 'commission', '15000'],
  ['5', 'logistics', '5000'],
  ['6', 'ads', '8000'],
  ['6', 'commission', '24000'],
  ['6', 'logistics', '12000'],
] as const
const allocations = [
  ['4', '1', '1'],
  ['4', '2', '1'],
  ['5', '2', '1'],
  ['6', '3', '2'],
] as const
const identity = [['1', 'true']] as const
const financialTotals = [['680000', '690000', '129000', '400000']] as const

const seedQueries = [
  ['SELECT id,name FROM expim.products ORDER BY id', products],
  ['SELECT id,product_id,market,sku FROM expim.listings ORDER BY id', listings],
  [
    `SELECT id,kind,canonical_payload,outcome,refusal_date::text,shortage
    FROM expim.commands ORDER BY id`,
    commands,
  ],
  [
    `SELECT id,command_id,kind,product_id,date::text,quantity
    FROM expim.operations ORDER BY id`,
    operations,
  ],
  ['SELECT operation_id,unit_cost FROM expim.receipts ORDER BY operation_id', receipts],
  ['SELECT operation_id,listing_id,unit_price FROM expim.sales ORDER BY operation_id', sales],
  ['SELECT sale_id,kind,amount FROM expim.expenses ORDER BY sale_id,kind', expenses],
  ['SELECT sale_id,receipt_id,quantity FROM expim.allocations ORDER BY 1,2', allocations],
  ['SELECT singleton,(uuid IS NOT NULL)::text FROM expim.ledger_identity', identity],
] as const

const financialQuery = `SELECT
  (SELECT sum(o.quantity*r.unit_cost) FROM expim.operations o
    JOIN expim.receipts r ON r.operation_id=o.id),
  (SELECT sum(o.quantity*s.unit_price) FROM expim.operations o
    JOIN expim.sales s ON s.operation_id=o.id),
  (SELECT sum(amount) FROM expim.expenses),
  (SELECT sum(a.quantity*r.unit_cost) FROM expim.allocations a
    JOIN expim.receipts r ON r.operation_id=a.receipt_id)`

const constraints = [
  ['allocations_pkey'],
  ['allocations_quantity_positive'],
  ['allocations_receipt_fk'],
  ['allocations_sale_fk'],
  ['commands_kind_valid'],
  ['commands_outcome_fields_valid'],
  ['commands_outcome_valid'],
  ['commands_pkey'],
  ['commands_refusal_date_valid'],
  ['expenses_amount_nonnegative'],
  ['expenses_kind_valid'],
  ['expenses_pkey'],
  ['expenses_sale_fk'],
  ['ledger_identity_pkey'],
  ['ledger_identity_singleton'],
  ['listings_id_positive'],
  ['listings_market_sku_unique'],
  ['listings_market_valid'],
  ['listings_pkey'],
  ['listings_product_fk'],
  ['listings_product_market_unique'],
  ['listings_sku_present'],
  ['operations_command_fk'],
  ['operations_command_unique'],
  ['operations_date_valid'],
  ['operations_id_positive'],
  ['operations_kind_valid'],
  ['operations_pkey'],
  ['operations_product_fk'],
  ['operations_quantity_positive'],
  ['products_id_positive'],
  ['products_name_present'],
  ['products_pkey'],
  ['receipts_operation_fk'],
  ['receipts_pkey'],
  ['receipts_unit_cost_positive'],
  ['sales_listing_fk'],
  ['sales_operation_fk'],
  ['sales_pkey'],
  ['sales_unit_price_positive'],
] as const

const indexes = [
  [
    'allocations_by_receipt',
    'CREATE INDEX allocations_by_receipt ON expim.allocations USING btree (receipt_id)',
  ],
  [
    'operations_product_history',
    'CREATE INDEX operations_product_history ON expim.operations USING btree (product_id, date, id)',
  ],
  [
    'sales_listing_history',
    'CREATE INDEX sales_listing_history ON expim.sales USING btree (listing_id, operation_id)',
  ],
] as const

async function assertRows(
  client: Client,
  text: string,
  expected: readonly (readonly (string | null)[])[],
): Promise<void> {
  const result = await client.query<(string | null)[]>({ text, rowMode: 'array' })
  assert.deepEqual(result.rows, expected)
}

test('schema seeds exact catalog, operations and financial facts', async (t: TestContext): Promise<void> => {
  const client = await seededClient(t)
  for (const [query, expected] of seedQueries) await assertRows(client, query, expected)
  await assertRows(client, financialQuery, financialTotals)
})

test('schema exposes the base-table constraint and index catalog', async (t: TestContext): Promise<void> => {
  const client = await seededClient(t)
  await assertRows(
    client,
    `SELECT conname FROM pg_constraint
    WHERE connamespace='expim'::regnamespace AND contype NOT IN ('n','t')
    AND pg_get_constraintdef(oid)<>''
    ORDER BY conname`,
    constraints,
  )
  await assertRows(
    client,
    `SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='expim'
    AND indexname IN ('allocations_by_receipt','operations_product_history','sales_listing_history')
    ORDER BY indexname`,
    indexes,
  )
})
