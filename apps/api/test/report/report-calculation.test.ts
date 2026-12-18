import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseReport } from '@expim/contract'

import { ReportCalculation } from '../../src/report/report-calculation.ts'
import { ReportIntegrityError } from '../../src/report/report-integrity-error.ts'
import type { Facts } from '../../src/report/types.ts'

const id = '00000000-0000-4000-8000-000000000001'
const period = { from: '2026-12-03', to: '2026-12-03' }
const item = { id: 1n, name: 'Товар', market: 'Ozon', sku: 'A' } as const
const receipt = {
  id: 1n,
  date: '2026-12-01',
  productId: 1n,
  quantity: 4n,
  unitCost: 9007199254740993n,
}
const early = {
  id: 1n,
  date: '2026-12-02',
  productId: 1n,
  quantity: 2n,
  sku: item.sku,
  market: item.market,
  unitPrice: 1n,
  commission: 0n,
  logistics: 0n,
  ads: 0n,
}
const sale = { ...early, id: 2n, date: '2026-12-03', quantity: 1n }
const first = { receiptId: 1n, saleId: 1n, quantity: 2n }
const last = { receiptId: 1n, saleId: 2n, quantity: 1n }
const facts: Facts = {
  catalog: [item],
  receipts: [receipt],
  sales: [early, sale],
  allocations: [first, last],
}

test('earlier sales consume stock without contributing to period totals', () => {
  const report = ReportCalculation.calculate(id, period, facts)
  assert.deepEqual(parseReport(report), report)
  assert.equal(report.stockValue, '9007199254740993')
  assert.equal(report.totals.profit, '-9007199254740992')
  assert.equal(report.sales.length, 1)
  assert.equal(report.receipts.length, 0)
  assert.deepEqual(ReportCalculation.calculate(id, period, facts), report)
})

test('rejects history that goes backwards across batches', () => {
  const calculation = ReportCalculation.open(id, period, facts)
  calculation.addSales([early], [first])
  assert.throws(() => calculation.addSales([early, sale], [first, last]), ReportIntegrityError)
})

test('a built report cannot be extended or rebuilt', () => {
  const calculation = ReportCalculation.open(id, period, facts)
  calculation.addSales(facts.sales, facts.allocations)
  calculation.build()
  assert.throws(() => calculation.addSales([], []), /already built/)
  assert.throws(() => calculation.build(), /already built/)
})

function rejects(name: string, changes: Partial<Facts>) {
  test(name, () =>
    assert.throws(
      () => ReportCalculation.calculate(id, period, { ...facts, ...changes }),
      ReportIntegrityError,
    ),
  )
}

rejects('unclaimed allocation', { allocations: [first, last, { ...last, saleId: 3n }] })
rejects('duplicated sale and receipt pair despite correct total', {
  allocations: [{ ...first, quantity: 1n }, { ...first, quantity: 1n }, last],
})
rejects('missing allocation before the period', { allocations: [last] })
rejects('unrelated SKU before the period', { sales: [{ ...early, sku: 'B' }, sale] })
rejects('unknown market for this product', { sales: [early, { ...sale, market: 'WB' }] })
rejects('duplicate catalog mapping', { catalog: [item, item] })
rejects('ambiguous SKU across products', { catalog: [item, { ...item, id: 2n }] })
rejects('duplicate receipt ID across days', {
  receipts: [receipt, { ...receipt, date: '2026-12-02' }],
})
rejects('out of order sales', { sales: [sale, early] })
rejects('future receipt included in input', {
  receipts: [receipt, { ...receipt, id: 2n, date: '2026-12-04' }],
})
rejects('invalid calendar date', { receipts: [{ ...receipt, date: '2026-02-29' }] })
rejects('negative fees in earlier history', { sales: [{ ...early, ads: -1n }, sale] })
rejects('nonpositive quantity before the period', {
  sales: [{ ...early, quantity: 0n }, sale],
  allocations: [last],
})
rejects('out of range price', { receipts: [{ ...receipt, unitCost: 9223372036854775808n }] })
