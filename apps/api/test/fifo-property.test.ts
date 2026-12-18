import { test } from 'node:test'
import assert from 'node:assert/strict'

import * as fc from 'fast-check'
import { KIND } from '@expim/contract/constants'

import { Fifo } from '../src/domain/fifo.ts'

import type { Entry } from './fifo/types.ts'
import { oracle, checkBalances } from './fifo/oracle.ts'

const operation = fc.record({
  date: fc.integer({ min: 1, max: 5 }).map((day) => `2026-12-0${day}`),
  product: fc.integer({ min: 1, max: 2 }),
  kind: fc.constantFrom('receipt', 'receipt', 'sale'),
  quantity: fc.bigInt({ min: 1n, max: 7n }),
  price: fc.bigInt({ min: 1n, max: 9223372036854775807n }),
})
const history = fc.array(operation, { minLength: 1, maxLength: 40 }).map((rows) =>
  rows.map((entry, i) => {
    const id = BigInt(i + 1)
    return entry.kind === KIND.receipt
      ? { ...entry, kind: KIND.receipt, id: Fifo.receiptMovementId(id) }
      : { ...entry, kind: KIND.sale, id: Fifo.saleMovementId(id) }
  }),
)

function compare(entries: readonly Entry[]) {
  const ordered = entries.toSorted((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    if (a.kind !== b.kind) return a.kind === KIND.receipt ? -1 : 1
    return a.id < b.id ? -1 : 1
  })
  const result = new Fifo(ordered).allocate()
  assert.deepEqual(result, oracle(entries))
  if (Array.isArray(result)) checkBalances(ordered, result)
  return result
}

test('FIFO matches unit oracle, isolated by product, including backdated insertion', async () => {
  await fc.assert(
    fc.property(history, (entries) => {
      const a = entries.filter((event) => event.product === 1)
      const b = entries.filter((event) => event.product === 2)
      const beforeB = compare(b)
      const late: Entry = {
        kind: KIND.receipt,
        product: 1,
        id: Fifo.receiptMovementId(100n),
        date: '2026-12-01',
        quantity: 4n,
        price: 90000n,
      }
      compare(a)
      const after = compare([...a, late])
      assert.deepEqual(after, oracle([late, ...a]))
      assert.deepEqual(compare(b), beforeB)
    }),
    { seed: 261217, numRuns: 1000 },
  )
})
