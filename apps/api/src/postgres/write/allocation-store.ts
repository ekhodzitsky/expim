import { and, eq, inArray, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { PoolClient } from 'pg'
import { KIND } from '@expim/contract/constants'

import { Fifo } from '../../domain/fifo.ts'
import type { Allocation, Movement } from '../../domain/fifo-types.ts'
import { allocations, operations, products } from '../schema.ts'
import { integrityError } from '../storage-error.ts'

import { AllocationAppender } from './allocation-appender.ts'
import { ALLOCATION_BATCH } from './write-constants.ts'
import type { SaleToAppend } from './write-types.ts'

// Owns the derived allocations under the product lock: append, verified replay or full rebuild.
export class AllocationStore {
  private readonly db
  private readonly client: PoolClient

  constructor(client: PoolClient) {
    this.db = drizzle(client)
    this.client = client
  }

  private async history(product: bigint) {
    const rows = await this.db
      .select({
        id: operations.id,
        date: operations.date,
        quantity: operations.quantity,
        kind: operations.kind,
      })
      .from(operations)
      .where(eq(operations.product_id, product))
    return new Fifo(rows.map(AllocationStore.movement).sort(Fifo.compare)).allocate()
  }

  // Stored IDs and kinds cross the boundary as raw values; brand them before replay.
  private static movement(row: {
    readonly kind: Movement['kind']
    readonly id: bigint
    readonly date: string
    readonly quantity: bigint
  }): Movement {
    const common = { date: row.date, quantity: row.quantity }
    switch (row.kind) {
      case KIND.receipt:
        return { ...common, kind: KIND.receipt, id: Fifo.receiptMovementId(row.id) }
      case KIND.sale:
        return { ...common, kind: KIND.sale, id: Fifo.saleMovementId(row.id) }
    }
    return integrityError()
  }

  private forProduct(product: bigint) {
    const ids = this.db
      .select({ id: operations.id })
      .from(operations)
      .where(and(eq(operations.product_id, product), eq(operations.kind, KIND.sale)))
    return inArray(allocations.sale_id, ids)
  }

  private async changes(product: bigint, expected: readonly Allocation[]) {
    const stored = await this.db.select().from(allocations).where(this.forProduct(product))
    // The pair is unique in both the primary key and the FIFO output. Removing matches
    // also exposes stale links that no longer appear in the recomputed history.
    const pairs = new Map(stored.map((row) => [`${row.sale_id}/${row.receipt_id}`, row]))
    const affected = new Set<bigint>()
    for (const row of expected) {
      const key = `${row.saleId}/${row.receiptId}`
      if (pairs.get(key)?.quantity !== row.quantity) affected.add(row.saleId)
      pairs.delete(key)
    }
    for (const row of pairs.values()) affected.add(row.sale_id)
    return affected
  }

  private async save(rows: readonly Allocation[]) {
    for (let start = 0; start < rows.length; start += ALLOCATION_BATCH) {
      const batch = rows.slice(start, start + ALLOCATION_BATCH)
      // Bind one array per column. All three arrays come from the same ordered batch,
      // so unnest pairs the right quantities with their sale and receipt IDs.
      await this.db.execute(sql`
        INSERT INTO ${allocations} (sale_id,receipt_id,quantity)
        SELECT * FROM unnest(
          ${sql.param(batch.map((row) => row.saleId))}::bigint[],
          ${sql.param(batch.map((row) => row.receiptId))}::bigint[],
          ${sql.param(batch.map((row) => row.quantity))}::bigint[]
        )`)
    }
  }

  // The writer holds the product row lock for the entire replay and replacement.
  async refresh(product: bigint, sale?: SaleToAppend) {
    const appended = sale && (await new AllocationAppender(this.client).build(product, sale))
    if (appended) {
      await this.save(appended)
      return null
    }
    const expected = await this.history(product)
    if (!Array.isArray(expected)) return expected
    const affected = await this.changes(product, expected)
    const ids = [...affected]
    // A backdated command can change several sales, including ones on another market.
    // Replace complete splits of those sales only, in bounded parameter batches.
    for (let i = 0; i < ids.length; i += ALLOCATION_BATCH) {
      const batch = ids.slice(i, i + ALLOCATION_BATCH)
      await this.db
        .delete(allocations)
        .where(sql`${allocations.sale_id} = ANY(${sql.param(batch)}::bigint[])`)
    }
    await this.save(expected.filter((row) => affected.has(row.saleId)))
    return null
  }

  async verify() {
    const catalog = await this.db.select({ id: products.id }).from(products)
    let total = 0
    for (const { id } of catalog) {
      const expected = await this.history(id)
      if (!Array.isArray(expected)) integrityError()
      if ((await this.changes(id, expected)).size) integrityError()
      total += expected.length
    }
    // A partially restored allocation may point to a missing sale and evade product joins.
    if ((await this.db.$count(allocations)) !== total) integrityError()
  }

  async rebuild() {
    const catalog = await this.db
      .select({ id: products.id })
      .from(products)
      .orderBy(products.id)
      .for('update')
    // An explicit repair replaces all derived data, including orphaned links.
    await this.db.delete(allocations)
    for (const { id } of catalog) {
      const rows = await this.history(id)
      if (!Array.isArray(rows)) integrityError()
      await this.save(rows)
    }
    await this.verify()
  }
}
