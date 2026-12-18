import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseReport, parseReceipt, parseSale, type Totals } from '@expim/contract'

import { fixture } from './postgres/fixture.ts'
import { publishFixtureBackup, sale, all, connect } from './ledger/support.ts'

function amounts(t: Totals) {
  return [t.revenue, t.cost, t.expenses, t.profit, t.marginBp]
}

async function useLargeOperationIds(url: string): Promise<void> {
  await using sql = await connect(url)
  await sql.client.query("SELECT setval('expim.operations_id_seq',$1,false)", ['9007199254740993'])
}

test('demo totals and breakdowns agree with independent fixtures', async (t) => {
  const db = await fixture(t)
  const report = await db.report(all)
  assert.deepEqual(parseReport(report), report)
  assert.deepEqual(amounts(report.totals), ['690000', '400000', '129000', '161000', '2333'])
  assert.deepEqual(report.byProduct.map(amounts), [
    ['450000', '280000', '85000', '85000', '1889'],
    ['240000', '120000', '44000', '76000', '3167'],
  ])
  assert.deepEqual(report.byMarket.map(amounts), [
    ['540000', '300000', '99000', '141000', '2611'],
    ['150000', '100000', '30000', '20000', '1333'],
  ])
})

test('inventory and profit per sold unit retain exact ratios', async (t) => {
  const db = await fixture(t)
  const report = await db.report(all)
  assert.deepEqual(
    report.byProduct.map((p) => [p.soldQuantity, p.profitPerUnit, p.profitShareBp]),
    [
      ['3', '28333', '5280'],
      ['2', '38000', '4720'],
    ],
  )
  assert.deepEqual(
    report.byMarket.map((m) => m.expenseShareBp),
    ['1833', '2000'],
  )
  assert.deepEqual(
    report.stock.map((s) => [s.quantity, s.value]),
    [
      ['1', '100000'],
      ['3', '180000'],
    ],
  )
  assert.equal(report.asOf, '2026-12-07')
})

test('inventory uses all previous allocations but skips later depletion', async (t) => {
  const db = await fixture(t)
  const day = async (n: number) => {
    const date = `2026-12-0${n}`
    return db.report({ from: date, to: date })
  }
  const [one, four, five, six, seven] = await Promise.all([day(1), day(4), day(5), day(6), day(7)])
  assert.deepEqual(
    [four, five, six, seven].map((r) => r.stockValue),
    ['680000', '500000', '400000', '280000'],
  )
  assert.deepEqual(amounts(four.totals), ['0', '0', '0', '0', null])
  assert.equal(four.byProduct[0]?.profitPerUnit, null)
  assert.equal(five.receipts.length, 0)
  assert.equal(five.sales.length, 1)
  assert.deepEqual(
    five.sales[0]?.allocations.map((a) => a.value),
    ['80000', '100000'],
  )
  assert.deepEqual(amounts(five.totals), ['300000', '180000', '55000', '65000', '2167'])
  assert.equal(six.totals.profit, '20000')
  assert.equal(one.stockValue, '80000')
  assert.deepEqual(one.stock[1]?.lots, [])
})

for (const [unitPrice, commission, expected] of [
  ['60000', '0', ['750000', '460000', '129000', '161000', '2147']],
  ['59990', '10', ['749990', '460000', '129010', '160980', '2146']],
] as const) {
  test(`sale with commission ${commission} remains in totals`, async (t) => {
    const db = await fixture(t)
    const input = { ...sale, productId: '2', unitPrice, commission }
    const result = await db.record('sale', { kind: 'sale', input })
    assert.ok(result.ok)
    assert.equal(result.result.id, '7')
    const report = await db.report(all)
    assert.equal(report.sales.length, 4)
    assert.deepEqual(amounts(report.totals), expected)
    assert.equal(report.stockValue, '220000')
    const last = await db.report({ from: '2026-12-08', to: null })
    assert.equal(last.sales[0]?.id, '7')
    assert.deepEqual(
      [last.sales[0]?.commission, last.sales[0]?.logistics, last.sales[0]?.ads],
      [commission, '0', '0'],
    )
    assert.equal(last.byProduct[1]?.profitShareBp, null)
    assert.equal(last.totals.profit, commission === '0' ? '0' : '-20')
  })
}

test('two int64 sales and two int64 lots keep every kopeck', async (t) => {
  const db = await fixture(t)
  const max = '9223372036854775807'
  await useLargeOperationIds(db.url)
  const item = { productId: '1', quantity: '1' }
  const receipt = parseReceipt({ ...item, date: '2026-11-01', unitCost: max })
  const order = parseSale({ ...sale, date: '2026-11-02', unitPrice: max, commission: '0' })
  for (const key of ['a', 'b']) {
    assert.ok((await db.record(`purchase-${key}`, { kind: 'receipt', input: receipt })).ok)
    assert.ok((await db.record(`sale-${key}`, { kind: 'sale', input: order })).ok)
  }
  await db.rebuild(publishFixtureBackup)
  const report = await db.report({ from: null, to: '2026-11-02' })
  assert.deepEqual(amounts(report.totals), [
    '18446744073709551614',
    '18446744073709551614',
    '0',
    '0',
    '0',
  ])
  assert.equal(
    (await db.report({ from: null, to: '2026-11-01' })).stockValue,
    '18446744073709551614',
  )
  assert.deepEqual(parseReport(report), report)
  assert.deepEqual(
    report.sales.map((row) => row.id),
    ['9007199254740994', '9007199254740996'],
  )
})

test('negative profit and contributions above 100% retain signs', async (t) => {
  const db = await fixture(t)
  const input = { ...sale, unitPrice: '15000', commission: '1000' }
  assert.ok((await db.record('loss', { kind: 'sale', input })).ok)
  const loss = await db.report(all)
  assert.deepEqual(
    loss.byProduct.map((row) => row.profitShareBp),
    ['-133', '10133'],
  )
  assert.equal(loss.byProduct[0]?.profitPerUnit, '-250')
})

test('empty journal retains as-of cutoff and zero-valued groups', async (t) => {
  const db = await fixture(t)
  const before = await db.report({ from: null, to: '2026-11-30' })
  assert.equal(before.stockValue, '0')
  assert.equal(before.asOf, '2026-11-30')
  assert.equal(before.stock.length, 2)
  assert.equal(before.byMarket[0]?.marginBp, null)
  assert.deepEqual(parseReport(before), before)
})

test('calendar endpoints and int64 lot products survive storage and report decoding', async (t) => {
  const db = await fixture(t)
  const max = '9223372036854775807'
  const square = '85070591730234615847396907784232501249'
  for (const date of ['0001-01-01', '9999-12-31']) {
    const input = { date, productId: '1', quantity: max, unitCost: max }
    assert.ok((await db.record(date, { kind: 'receipt', input })).ok)
    const report = parseReport(await db.report({ from: date, to: date }))
    assert.equal(report.receipts[0]?.date, date)
    assert.equal(report.receipts[0]?.quantity, max)
    assert.equal(report.stock[0]?.lots.at(-1)?.value, square)
  }
  await db.verify()
})
