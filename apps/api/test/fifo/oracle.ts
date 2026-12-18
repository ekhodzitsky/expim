import assert from 'node:assert/strict'

import type { Allocation, ReceiptMovementId, Shortage } from '../../src/domain/fifo-types.ts'

import type { Entry } from './types.ts'

// The oracle runs on bounded quantities and models each individual item.
export function oracle(input: readonly Entry[]): Allocation[] | Shortage {
  const allocations: Allocation[] = []
  const stock: ReceiptMovementId[] = []
  const ordered = input.toSorted(
    (a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || Number(a.id - b.id),
  )
  for (const event of ordered) {
    if (event.kind === 'receipt') {
      for (let i = 0n; i < event.quantity; i++) stock.push(event.id)
      continue
    }
    const shortage = event.quantity - BigInt(stock.length)
    if (shortage > 0n) return { date: event.date, shortage }
    const counts = new Map<ReceiptMovementId, bigint>()
    for (const id of stock.splice(0, Number(event.quantity))) {
      counts.set(id, (counts.get(id) ?? 0n) + 1n)
    }
    for (const [receiptId, quantity] of counts) {
      allocations.push({ receiptId, saleId: event.id, quantity })
    }
  }
  return allocations
}

export function checkBalances(events: readonly Entry[], rows: Allocation[]) {
  const remaining = new Map<bigint, bigint>()
  const prices = new Map<bigint, bigint>()
  let inputCost = 0n
  let soldCost = 0n
  for (const event of events) {
    if (event.kind === 'receipt') {
      inputCost += event.price * event.quantity
      remaining.set(event.id, event.quantity)
      prices.set(event.id, event.price)
      continue
    }
    let sold = 0n
    for (const row of rows.filter((r) => r.saleId === event.id)) {
      const available = remaining.get(row.receiptId)
      const price = prices.get(row.receiptId)
      assert.ok(available !== undefined && price !== undefined)
      assert.ok(row.quantity > 0n && row.quantity <= available)
      remaining.set(row.receiptId, available - row.quantity)
      sold += row.quantity
      soldCost += row.quantity * price
    }
    assert.equal(sold, event.quantity)
  }
  const inStock = [...remaining].reduce((total, [id, n]) => total + n * (prices.get(id) ?? 0n), 0n)
  assert.equal(inputCost, soldCost + inStock)
}
