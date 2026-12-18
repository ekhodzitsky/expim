import { KIND } from '@expim/contract/constants'

import { FIFO_ERROR } from './constants.ts'
import type {
  Allocation,
  Movement,
  ReceiptMovementId,
  SaleMovementId,
  Shortage,
} from './fifo-types.ts'

// A FIFO run holds the read-only history; each allocation builds its own open-lot queue.
export class Fifo {
  private readonly history: readonly Movement[]

  constructor(history: readonly Movement[]) {
    this.history = history
  }

  // IDs are branded at the input boundary to keep receipt and sale movements apart.
  static receiptMovementId(value: bigint): ReceiptMovementId {
    Fifo.positiveId<ReceiptMovementId>(value)
    return value
  }

  static saleMovementId(value: bigint): SaleMovementId {
    Fifo.positiveId<SaleMovementId>(value)
    return value
  }

  private static positiveId<T extends bigint>(value: bigint): asserts value is T {
    if (value <= 0n) throw new RangeError(FIFO_ERROR.id)
  }

  private static compareIds<T extends bigint>(left: T, right: T): number {
    if (left === right) return 0
    return left < right ? -1 : 1
  }

  // Receipts precede every sale on the same day. IDs only order movements of the same kind.
  static compare(left: Movement, right: Movement): number {
    if (left.date !== right.date) return left.date < right.date ? -1 : 1
    switch (left.kind) {
      case KIND.receipt:
        return right.kind === KIND.receipt ? Fifo.compareIds(left.id, right.id) : -1
      case KIND.sale:
        return right.kind === KIND.sale ? Fifo.compareIds(left.id, right.id) : 1
    }
    return left satisfies never
  }

  private static validate(movement: Movement, previous: Movement | undefined): void {
    if (movement.quantity <= 0n) throw new RangeError(FIFO_ERROR.quantity)
    if (previous && Fifo.compare(previous, movement) >= 0) throw new RangeError(FIFO_ERROR.order)
  }

  // Replay one product in ledger order. Each allocation exhausts a lot or completes a sale.
  allocate(): Allocation[] | Shortage {
    const allocations: Allocation[] = []
    const lots: { readonly id: ReceiptMovementId; available: bigint }[] = []
    let first = 0
    let previous: Movement | undefined
    for (const movement of this.history) {
      Fifo.validate(movement, previous)
      previous = movement
      if (movement.kind === KIND.receipt) {
        lots.push({ id: movement.id, available: movement.quantity })
        continue
      }
      const { id, date } = movement
      let needed = movement.quantity
      // The cursor stays on a partially consumed lot and advances only when exhausted.
      while (needed > 0n) {
        const lot = lots[first]
        if (!lot) return { date, shortage: needed }
        const quantity = lot.available < needed ? lot.available : needed
        allocations.push({ receiptId: lot.id, saleId: id, quantity })
        needed -= quantity
        lot.available -= quantity
        if (lot.available === 0n) first++
      }
    }
    return allocations
  }
}
