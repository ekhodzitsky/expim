import { and, eq, gte, lte, sql, type SQL } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { alias } from 'drizzle-orm/pg-core'
import type { PoolClient } from 'pg'

import { products, listings, operations, receipts, allocations, saleFacts } from '../schema.ts'

import { ReportHistory } from './report-history.ts'
import { REPORT_INTEGRITY } from './report-constants.ts'

// All reads share the caller's repeatable-read transaction; ordering matches SQL cursors and FIFO.
export class ReportQueries {
  private readonly db
  private readonly client: PoolClient

  constructor(client: PoolClient) {
    this.client = client
    this.db = drizzle(client)
  }

  // Product rows are left-joined to listings so products without a marketplace still appear.
  catalog() {
    return this.db
      .select({ id: products.id, name: products.name, market: listings.market, sku: listings.sku })
      .from(products)
      .leftJoin(listings, eq(products.id, listings.product_id))
      .orderBy(products.id, sql`${listings.market} collate "C"`)
  }

  // Check base-table joins first; sale_facts can hide orphaned detail rows behind its joins.
  integrity(end: string) {
    return this.client.query(REPORT_INTEGRITY, [end])
  }

  // Receipts before the period start are required too: they establish the opening FIFO lots.
  arrivals(end: string) {
    return this.db
      .select({
        id: operations.id,
        date: operations.date,
        productId: operations.product_id,
        unitCost: receipts.unit_cost,
        quantity: operations.quantity,
      })
      .from(operations)
      .innerJoin(receipts, eq(receipts.operation_id, operations.id))
      .where(lte(operations.date, end))
      .orderBy(operations.date, operations.id)
  }

  history(from: string) {
    return new ReportHistory(this.client).read(from)
  }

  sold(end: string, from?: string) {
    return this.saleRows(
      and(lte(saleFacts.date, end), from ? gte(saleFacts.date, from) : undefined),
    )
  }

  // Join both movement parents so an allocation with a missing subtype is not silently dropped.
  links(end: string, from?: string) {
    const saleOperations = alias(operations, 'sale_operations')
    const receiptOperations = alias(operations, 'receipt_operations')
    return this.db
      .select({
        saleId: allocations.sale_id,
        receiptId: allocations.receipt_id,
        quantity: allocations.quantity,
      })
      .from(allocations)
      .innerJoin(saleOperations, eq(saleOperations.id, allocations.sale_id))
      .leftJoin(receiptOperations, eq(receiptOperations.id, allocations.receipt_id))
      .where(and(lte(saleOperations.date, end), from ? gte(saleOperations.date, from) : undefined))
      .orderBy(saleOperations.date, saleOperations.id, receiptOperations.date, receiptOperations.id)
  }

  // Report rows are read from the zero-filled sale_facts view, never by ad hoc joins.
  private saleRows(condition: SQL | undefined) {
    return this.db
      .select({
        id: saleFacts.id,
        date: saleFacts.date,
        productId: saleFacts.product_id,
        market: saleFacts.market,
        sku: saleFacts.sku,
        quantity: saleFacts.quantity,
        unitPrice: saleFacts.unit_price,
        commission: saleFacts.commission,
        logistics: saleFacts.logistics,
        ads: saleFacts.ads,
      })
      .from(saleFacts)
      .where(condition)
      .orderBy(saleFacts.date, saleFacts.id)
  }
}
