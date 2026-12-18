import {
  type Allocation,
  type Product,
  type Receipt,
  type Stock,
  type ProductId,
  productId as toProductId,
  money,
  price,
  quantity as toQuantity,
  totalQuantity,
  receiptId,
} from '@expim/contract'

import { positive, valid } from './invariants.ts'
import type { Consumption, Lot, Queue, ReceiptFact, SaleConsumption } from './types.ts'

function portion(lot: Lot, quantity: bigint) {
  return {
    receiptId: receiptId(lot.id),
    date: lot.date,
    quantity: toQuantity(quantity),
    unitCost: price(lot.price),
    value: money(quantity * lot.price),
  }
}

function balance(productId: ProductId, queue: Queue): Stock {
  let value = 0n
  let quantity = 0n
  const lots = queue.lots.slice(queue.cursor).map((lot) => {
    value += lot.price * lot.left
    quantity += lot.left
    return portion(lot, lot.left)
  })
  return { productId, value: money(value), quantity: totalQuantity(quantity), lots }
}

// Mutable FIFO state for one report snapshot; receipts and sales must arrive in ledger order.
export class Warehouse {
  private readonly queues = new Map<ProductId, Queue>()
  constructor(products: readonly Product[]) {
    for (const p of products) this.queues.set(p.id, { lots: [], cursor: 0 })
  }
  // The queue is never reordered: appending a later receipt cannot change existing lots.
  receive(row: ReceiptFact): Receipt {
    positive(row.unitCost)
    const productId = toProductId(row.productId)
    const queue = this.queues.get(productId)
    valid(queue)
    const lot = {
      id: row.id,
      date: row.date,
      price: row.unitCost,
      left: row.quantity,
    }
    queue.lots.push(lot)
    return {
      id: receiptId(lot.id),
      date: lot.date,
      productId,
      quantity: toQuantity(lot.left),
      unitCost: price(lot.price),
    }
  }

  // Follow the stored links, checking that none skips an older open lot.
  consume(productId: ProductId, date: string, { links, details }: SaleConsumption): Consumption {
    const queue = this.queues.get(productId)
    valid(queue)
    let cost = 0n
    let quantity = 0n
    let previous: bigint | undefined
    const allocations: Allocation[] = []
    for (const link of links) {
      const lot = queue.lots[queue.cursor]
      const count = link.quantity
      valid(lot && lot.id === link.receiptId && lot.date <= date)
      positive(count)
      valid(count <= lot.left && previous !== lot.id)
      previous = lot.id
      lot.left -= count
      if (!lot.left) queue.cursor++
      quantity += count
      if (details) {
        cost += lot.price * count
        allocations.push(portion(lot, count))
      }
    }
    return details ? { details: true, cost, quantity, allocations } : { details: false, quantity }
  }

  // Remaining lots are the stock at the end of the snapshot, after every sale.
  balances() {
    const stock = Array.from(this.queues, ([id, queue]) => balance(id, queue))
    return { stock, stockValue: money(stock.reduce((sum, row) => sum + BigInt(row.value), 0n)) }
  }
}
