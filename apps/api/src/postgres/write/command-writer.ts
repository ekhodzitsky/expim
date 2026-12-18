import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { PoolClient } from 'pg'
import { KIND, FEE_KINDS } from '@expim/contract/constants'

import { Fifo } from '../../domain/fifo.ts'
import type { Shortage } from '../../domain/fifo-types.ts'
import type { Request, WriteResult } from '../../domain/types.ts'
import { CommandOutcome } from '../../domain/command-outcome.ts'
import { commands, products, listings, operations, receipts, sales, expenses } from '../schema.ts'
import { integrityError } from '../storage-error.ts'
import { OUTCOME } from '../constants.ts'
import { ledgerIdentity } from '../ledger-identity.ts'

import { SQL } from './write-constants.ts'
import type { ReceiptRequest, SaleRequest } from './write-types.ts'
import { CommandReplay } from './command-replay.ts'
import { AllocationStore } from './allocation-store.ts'

// The caller commits both accepted operations and stored stock refusals.
export class CommandWriter {
  private readonly client: PoolClient
  private readonly databaseId: string
  private readonly db
  private readonly request: Request
  private readonly product: bigint

  constructor(client: PoolClient, databaseId: string, request: Request) {
    this.client = client
    this.databaseId = databaseId
    this.db = drizzle(client)
    this.request = request
    this.product = BigInt(request.input.productId)
  }

  async record(): Promise<WriteResult> {
    const request = this.request
    // The locks must always be taken in this order: identity, command key, product.
    // FOR SHARE pins the identity even if the command waits for a product lock.
    if ((await ledgerIdentity(this.client)) !== this.databaseId) integrityError()
    // A key may refer to a different product. Serialize it first, even before a row exists.
    // The following statement gets a fresh READ COMMITTED snapshot after any lock wait.
    await this.client.query(SQL.keyLock, [request.key])
    const previous = await new CommandReplay(this.client).find(request)
    if (previous) return previous
    const [product] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, this.product))
      .for('update')
    if (!product) return CommandOutcome.missingProduct()
    switch (request.kind) {
      case KIND.sale: {
        const [listing] = await this.db
          .select({ id: listings.id })
          .from(listings)
          .where(
            and(eq(listings.product_id, this.product), eq(listings.market, request.input.market)),
          )
        if (!listing) return CommandOutcome.missingListing()
        return this.apply(request, () => this.sell(request, listing.id))
      }
      case KIND.receipt:
        return this.apply(request, () => this.receive(request))
    }
    return request satisfies never
  }

  private async remember({ key, kind, payload }: Request, deficit?: Shortage) {
    await this.db.insert(commands).values({
      id: key,
      kind,
      canonical_payload: payload,
      outcome: deficit ? OUTCOME.refused : OUTCOME.ok,
      refusal_date: deficit?.date,
      shortage: deficit?.shortage,
    })
  }

  private async apply(request: Request, insert: () => Promise<bigint>): Promise<WriteResult> {
    // Keep both locks across a business refusal. Technical failures abort the outer transaction.
    await this.client.query(SQL.save)
    await this.remember(request)
    const id = await insert()
    const sale =
      request.kind === KIND.sale
        ? {
            id: Fifo.saleMovementId(id),
            date: request.input.date,
            quantity: BigInt(request.input.quantity),
          }
        : undefined
    const deficit = await new AllocationStore(this.client).refresh(this.product, sale)
    if (deficit) {
      await this.client.query(SQL.undo)
      await this.remember(request, deficit)
    }
    await this.client.query(SQL.release)
    return deficit
      ? CommandOutcome.refused(deficit.date, deficit.shortage)
      : CommandOutcome.saved(request.kind, id, false)
  }

  private async operation({ key, kind, input }: Request): Promise<bigint> {
    const [row] = await this.db
      .insert(operations)
      .values({
        command_id: key,
        kind,
        product_id: this.product,
        date: input.date,
        quantity: BigInt(input.quantity),
      })
      .returning({ id: operations.id })
    if (!row) integrityError()
    return row.id
  }

  private async receive(request: ReceiptRequest): Promise<bigint> {
    const id = await this.operation(request)
    await this.db.insert(receipts).values({
      operation_id: id,
      unit_cost: BigInt(request.input.unitCost),
    })
    return id
  }

  private async sell(request: SaleRequest, listing: bigint): Promise<bigint> {
    const { input } = request
    const id = await this.operation(request)
    await this.db.insert(sales).values({
      operation_id: id,
      listing_id: listing,
      unit_price: BigInt(input.unitPrice),
    })
    const fees = FEE_KINDS.map((kind) => ({
      sale_id: id,
      kind,
      amount: BigInt(input[kind]),
    })).filter((fee) => fee.amount > 0n)
    if (fees.length) await this.db.insert(expenses).values(fees)
    return id
  }
}
