import { test } from 'node:test'
import assert from 'node:assert/strict'

import { Fault, parseReport } from '../src/index.ts'

const totals = {
  revenue: '300000',
  cost: '180000',
  commission: '30000',
  logistics: '10000',
  ads: '15000',
  expenses: '55000',
  profit: '65000',
  marginBp: '2167',
  expenseShareBp: '1833',
}
const date = '2026-12-05'
const lot = { receiptId: '1', date: '2026-12-01', quantity: '1', unitCost: '80000', value: '80000' }
const later = {
  receiptId: '2',
  date: '2026-12-03',
  quantity: '1',
  unitCost: '100000',
  value: '100000',
}
const empty = {
  revenue: '0',
  cost: '0',
  commission: '0',
  logistics: '0',
  ads: '0',
  expenses: '0',
  profit: '0',
  marginBp: null,
  expenseShareBp: null,
}
const report = {
  databaseId: '4d555447-12aa-4ca0-b7a5-5234f89a1a83',
  period: { from: date, to: date },
  asOf: date,
  products: [
    { id: '1', name: 'А', markets: ['Ozon', 'WB'] },
    { id: '2', name: 'Б', markets: ['Ozon'] },
  ],
  totals,
  byProduct: [
    {
      ...totals,
      productId: '1',
      soldQuantity: '2',
      profitPerUnit: '32500',
      profitShareBp: '10000',
    },
    { ...empty, productId: '2', soldQuantity: '0', profitPerUnit: null, profitShareBp: '0' },
  ],
  byMarket: [
    { ...totals, market: 'Ozon' },
    { ...empty, market: 'WB' },
  ],
  receipts: [],
  sales: [
    {
      ...totals,
      date,
      sku: 'A',
      id: '4',
      productId: '1',
      market: 'Ozon',
      quantity: '2',
      unitPrice: '150000',
      allocations: [lot, later],
    },
  ],
  stock: [
    {
      productId: '1',
      quantity: '2',
      value: '200000',
      lots: [{ ...later, quantity: '2', value: '200000' }],
    },
    {
      productId: '2',
      quantity: '5',
      value: '300000',
      lots: [
        { receiptId: '3', date: '2026-12-04', quantity: '5', unitCost: '60000', value: '300000' },
      ],
    },
  ],
  stockValue: '500000',
}

test('the client validates nested report fields, including lots outside the period', () => {
  assert.deepEqual(parseReport(report), report)
  assert.throws(() => parseReport({ ...report, databaseId: 'bad' }), Fault)
  assert.throws(() => parseReport({ ...report, totals: { ...totals, profit: 65000 } }), Fault)
  assert.throws(
    () =>
      parseReport({
        ...report,
        sales: [{ ...report.sales[0], allocations: [{ ...lot, price: 8 }] }],
      }),
    Fault,
  )
  assert.throws(() => parseReport({ ...report, period: { from: null } }), Fault)
  assert.equal(
    parseReport({ ...report, stockValue: '18446744073709551614' }).stockValue,
    '18446744073709551614',
  )
})
