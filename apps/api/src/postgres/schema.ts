import { bigint, date, pgTable, pgView, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core'
import type { Market, Result } from '@expim/contract/types'

import type { ExpenseKind, Outcome } from './types.ts'

// Drizzle mirrors tables.sql and views.sql; the SQL files remain the source of physical constraints.
const int64 = () => bigint({ mode: 'bigint' })
const id = () => int64().primaryKey().generatedByDefaultAsIdentity()
const day = () => date({ mode: 'string' })

export const products = pgTable('products', {
  id: id(),
  name: text().notNull(),
})
export const listings = pgTable(
  'listings',
  {
    id: id(),
    product_id: int64()
      .notNull()
      .references(() => products.id),
    market: text().$type<Market>().notNull(),
    sku: text().notNull(),
  },
  (t) => [unique().on(t.market, t.sku), unique().on(t.product_id, t.market)],
)

export const commands = pgTable('commands', {
  id: text().primaryKey(),
  kind: text().$type<Result['kind']>().notNull(),
  canonical_payload: text().notNull(),
  outcome: text().$type<Outcome>().notNull(),
  refusal_date: day(),
  shortage: int64(),
})
const commandKey = () =>
  text()
    .notNull()
    .references(() => commands.id)

export const operations = pgTable('operations', {
  id: id(),
  command_id: commandKey().unique(),
  kind: text().$type<Result['kind']>().notNull(),
  product_id: int64()
    .notNull()
    .references(() => products.id),
  date: day().notNull(),
  quantity: int64().notNull(),
})
export const receipts = pgTable('receipts', {
  operation_id: int64()
    .primaryKey()
    .references(() => operations.id),
  unit_cost: int64().notNull(),
})
export const sales = pgTable('sales', {
  operation_id: int64()
    .primaryKey()
    .references(() => operations.id),
  listing_id: int64()
    .notNull()
    .references(() => listings.id),
  unit_price: int64().notNull(),
})

export const expenses = pgTable(
  'expenses',
  {
    sale_id: int64()
      .notNull()
      .references(() => sales.operation_id),
    kind: text().$type<ExpenseKind>().notNull(),
    amount: int64().notNull(),
  },
  (t) => [primaryKey({ columns: [t.sale_id, t.kind] })],
)
export const allocations = pgTable(
  'allocations',
  {
    sale_id: int64()
      .notNull()
      .references(() => sales.operation_id),
    receipt_id: int64()
      .notNull()
      .references(() => receipts.operation_id),
    quantity: int64().notNull(),
  },
  (t) => [primaryKey({ columns: [t.sale_id, t.receipt_id] })],
)
export const identity = pgTable('ledger_identity', {
  singleton: int64().primaryKey(),
  uuid: uuid().notNull(),
})

// One row per sale with every fee kind zero-filled; this view is the single report aggregation source.
export const saleFacts = pgView('sale_facts', {
  id: int64().notNull(),
  date: day().notNull(),
  product_id: int64().notNull(),
  market: text().$type<Market>().notNull(),
  sku: text().notNull(),
  quantity: int64().notNull(),
  unit_price: int64().notNull(),
  commission: int64().notNull(),
  logistics: int64().notNull(),
  ads: int64().notNull(),
}).existing()
