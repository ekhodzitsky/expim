import { eq, ne, notExists, or } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { PoolClient } from 'pg'

import { OUTCOME } from '../constants.ts'
import {
  allocations,
  commands,
  expenses,
  listings,
  operations,
  products,
  receipts,
  sales,
} from '../schema.ts'
import { integrityError } from '../storage-error.ts'
import { DEMO_FACTS, STORED_COMMANDS } from '../stored-command-constants.ts'
import { verifyStoredCommand } from '../stored-command.ts'
import type { Fact } from '../stored-command-types.ts'

import { INVALID_SEQUENCES } from './primary-ledger-check-constants.ts'

export class PrimaryLedgerCheck {
  private readonly client: PoolClient
  private readonly db

  constructor(client: PoolClient) {
    this.client = client
    this.db = drizzle(client)
  }

  async verify(): Promise<void> {
    if (await this.hasBrokenLinks()) integrityError()
    if ((await this.client.query(INVALID_SEQUENCES)).rowCount) integrityError()
    await this.verifyLabels()
    await this.verifyCommands()
  }

  private async hasBrokenLinks(): Promise<boolean> {
    if (await this.hasBrokenCommands()) return true
    if (await this.hasBrokenReferences()) return true
    return this.hasBrokenAllocations()
  }

  private async hasBrokenCommands(): Promise<boolean> {
    const db = this.db
    const missing = await db
      .select({ id: operations.id })
      .from(operations)
      .where(notExists(db.select().from(commands).where(eq(commands.id, operations.command_id))))
      .limit(1)
    if (missing.length) return true
    const mismatch = await db
      .select({ id: operations.id })
      .from(operations)
      .innerJoin(commands, eq(commands.id, operations.command_id))
      .where(or(ne(commands.outcome, OUTCOME.ok), ne(commands.kind, operations.kind)))
      .limit(1)
    if (mismatch.length) return true
    const noProduct = await db
      .select({ id: operations.id })
      .from(operations)
      .where(notExists(db.select().from(products).where(eq(products.id, operations.product_id))))
      .limit(1)
    return noProduct.length > 0
  }

  private async hasBrokenReferences(): Promise<boolean> {
    const db = this.db
    const checks = [
      db
        .select({ id: receipts.operation_id })
        .from(receipts)
        .where(
          notExists(db.select().from(operations).where(eq(operations.id, receipts.operation_id))),
        )
        .limit(1),
      db
        .select({ id: sales.operation_id })
        .from(sales)
        .where(notExists(db.select().from(operations).where(eq(operations.id, sales.operation_id))))
        .limit(1),
      db
        .select({ id: sales.operation_id })
        .from(sales)
        .where(notExists(db.select().from(listings).where(eq(listings.id, sales.listing_id))))
        .limit(1),
      db
        .select({ id: listings.id })
        .from(listings)
        .where(notExists(db.select().from(products).where(eq(products.id, listings.product_id))))
        .limit(1),
      db
        .select({ id: expenses.sale_id })
        .from(expenses)
        .where(notExists(db.select().from(sales).where(eq(sales.operation_id, expenses.sale_id))))
        .limit(1),
    ]
    for (const check of checks) {
      if ((await check).length) return true
    }
    return false
  }

  private async hasBrokenAllocations(): Promise<boolean> {
    const db = this.db
    const checks = [
      db
        .select({ id: allocations.sale_id })
        .from(allocations)
        .where(
          notExists(db.select().from(sales).where(eq(sales.operation_id, allocations.sale_id))),
        )
        .limit(1),
      db
        .select({ id: allocations.receipt_id })
        .from(allocations)
        .where(
          notExists(
            db.select().from(receipts).where(eq(receipts.operation_id, allocations.receipt_id)),
          ),
        )
        .limit(1),
      db
        .select({ id: sales.operation_id })
        .from(sales)
        .innerJoin(operations, eq(operations.id, sales.operation_id))
        .innerJoin(listings, eq(listings.id, sales.listing_id))
        .where(ne(operations.product_id, listings.product_id))
        .limit(1),
    ]
    for (const check of checks) {
      if ((await check).length) return true
    }
    return false
  }

  private async verifyLabels(): Promise<void> {
    // PostgreSQL's space character class depends on the database locale.
    const labels = await this.db
      .select({ label: products.name })
      .from(products)
      .unionAll(this.db.select({ label: listings.sku }).from(listings))
    for (const { label } of labels) {
      if (typeof label !== 'string' || !label.trim()) integrityError()
    }
  }

  private async verifyCommands(): Promise<void> {
    const { rows } = await this.client.query<Fact>(STORED_COMMANDS)
    let demoCount = 0
    for (const row of rows) {
      const demo = DEMO_FACTS.get(row.id)
      verifyStoredCommand(row)
      if (demo) demoCount++
    }
    // An imported ledger can omit demo data. A partial seed indicates damage.
    if (demoCount && demoCount !== DEMO_FACTS.size) integrityError()
  }
}
