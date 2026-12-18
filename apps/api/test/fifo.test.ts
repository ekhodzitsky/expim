import assert from 'node:assert/strict'
import { test } from 'node:test'

import { KIND } from '@expim/contract/constants'

import { Fifo } from '../src/domain/fifo.ts'
import type { Movement } from '../src/domain/fifo-types.ts'

const receipt = (id: bigint, day: string, quantity: bigint): Movement => ({
  kind: KIND.receipt,
  id: Fifo.receiptMovementId(id),
  date: `2026-12-${day}`,
  quantity,
})
const sale = (id: bigint, day: string, quantity: bigint): Movement => ({
  kind: KIND.sale,
  id: Fifo.saleMovementId(id),
  date: `2026-12-${day}`,
  quantity,
})

test('Ozon and WB share the lots of product A', () => {
  const history = [
    receipt(1n, '01', 1n),
    receipt(2n, '03', 3n),
    sale(1n, '05', 2n),
    sale(2n, '06', 1n),
  ]
  const rows = new Fifo(history).allocate()
  assert.deepEqual(rows, [
    { receiptId: 1n, saleId: 1n, quantity: 1n },
    { receiptId: 2n, saleId: 1n, quantity: 1n },
    { receiptId: 2n, saleId: 2n, quantity: 1n },
  ])
  assert.ok(Array.isArray(rows))
  assert.deepEqual(
    rows.map((row) => row.quantity * (row.receiptId === 1n ? 80000n : 100000n)),
    [80000n, 100000n, 100000n],
  )
  assert.deepEqual(new Fifo(history).allocate(), rows)
  const earlier = sale(3n, '04', 2n)
  assert.deepEqual(new Fifo(history.toSpliced(2, 0, earlier)).allocate(), {
    date: '2026-12-06',
    shortage: 1n,
  })
})

test('the first unsatisfied sale determines the deficit, even with same-day sales', () => {
  const sales = [sale(1n, '05', 1n), sale(2n, '05', 1n)]
  assert.deepEqual(new Fifo([...sales, receipt(1n, '06', 4n)]).allocate(), {
    date: '2026-12-05',
    shortage: 1n,
  })
  assert.deepEqual(new Fifo([receipt(1n, '05', 2n), sale(1n, '05', 5n)]).allocate(), {
    date: '2026-12-05',
    shortage: 3n,
  })
})

test('numeric ID orders same-day lots before sales without expanding units', () => {
  const a = receipt(BigInt('2'), '03', 9223372036854775806n)
  const b = receipt(BigInt('10'), '03', 1n)
  const order = sale(1n, '03', a.quantity + 1n)
  assert.deepEqual(new Fifo([a, b, order]).allocate(), [
    { receiptId: 2n, saleId: 1n, quantity: a.quantity },
    { receiptId: 10n, saleId: 1n, quantity: 1n },
  ])
  assert.throws(() => new Fifo([b, a, order]).allocate(), RangeError)
  assert.throws(() => new Fifo([a, sale(1n, '03', 1n), b]).allocate(), RangeError)
  assert.throws(() => new Fifo([receipt(1n, '03', 0n)]).allocate(), RangeError)
  assert.deepEqual(new Fifo([]).allocate(), [])
})

test('movement identifiers are positive', () => {
  assert.equal(Fifo.receiptMovementId(1n), 1n)
  assert.equal(Fifo.saleMovementId(1n), 1n)
  assert.throws(() => Fifo.receiptMovementId(0n), RangeError)
  assert.throws(() => Fifo.saleMovementId(-1n), RangeError)
})
