import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  Fault,
  parseSale,
  parseReceipt,
  parsePeriod,
  parseResult,
  parseError,
  basisPoints,
  expense,
  money,
  price,
  productId,
  quantity,
  receiptId,
  saleId,
  totalQuantity,
} from '../src/index.ts'

const receipt = { date: '2026-12-02', productId: '1', quantity: '1', unitCost: '90000' }
const sale = {
  date: '2026-12-08',
  productId: '2',
  market: 'Ozon',
  quantity: '1',
  unitPrice: '59990',
  commission: '10',
  logistics: '0',
  ads: '0',
}
const max = '9223372036854775807'

test('receipt, sale, result and refusal follow the wire examples', () => {
  assert.deepEqual(parseReceipt(receipt), receipt)
  assert.deepEqual(parseSale(sale), sale)
  const result = { id: '2', kind: 'sale' }
  assert.deepEqual(parseResult(result), result)
  const error = {
    code: 'insufficient_stock',
    date: '2026-12-06',
    shortage: '1',
    message: 'Дефицит',
  }
  assert.deepEqual(parseError(error), error)
  assert.throws(() => parseResult({ ...result, id: 2 }), Fault)
  assert.throws(() => parseError({ ...error, shortage: 1 }), Fault)
})

test('reject extra, absent, malformed and unsafe command fields', () => {
  const { ads, ...incomplete } = sale
  assert.equal(ads, '0')
  assert.throws(() => parseSale(incomplete), Fault)
  assert.throws(() => parseSale({ ...sale, sku: 'other' }), { status: 400 })
  assert.throws(() => parseSale({ ...sale, market: 'Other' }), { status: 422 })
  assert.throws(() => parseReceipt({ ...receipt, date: '2026-02-29' }), Fault)
  for (const quantity of [
    null,
    1,
    1.1,
    '1.1',
    '-0',
    '0',
    '+1',
    '1e2',
    '01',
    ' 1',
    '1\n',
    '1.0000000000000001',
  ]) {
    assert.throws(() => parseSale({ ...sale, quantity }), Fault)
  }
  assert.throws(() => parseSale({ ...sale, unitPrice: '9007199250000090.1' }), Fault)
  const unitPrice: unknown = JSON.parse('9007199250000090.1')
  assert.throws(() => parseSale({ ...sale, unitPrice }), Fault)
})

test('limit applies to each stored operand and preserves exact products', () => {
  const value = parseReceipt({ ...receipt, unitCost: max, quantity: max })
  assert.equal(
    BigInt(value.unitCost) * BigInt(value.quantity),
    85070591730234615847396907784232501249n,
  )
  for (const field of ['quantity', 'unitCost'] as const) {
    assert.throws(() => parseReceipt({ ...receipt, [field]: '9223372036854775808' }), {
      status: 422,
    })
    assert.throws(() => parseReceipt({ ...receipt, [field]: '0' }), Fault)
    assert.equal(parseReceipt({ ...receipt, [field]: '1' })[field], '1')
  }
})

test('request filters are calendar dates with inclusive ordered bounds', () => {
  assert.deepEqual(parsePeriod({}), { from: null, to: null })
  assert.deepEqual(parsePeriod({ from: '2024-02-29' }), { from: '2024-02-29', to: null })
  for (const query of [
    [],
    { date: '2026-01-01' },
    { from: '2025-02-29' },
    { to: null },
    { to: '0000-01-01' },
    { from: '2026-02-01', to: '2026-01-31' },
  ]) {
    assert.throws(() => parsePeriod(query), { status: 400 })
  }
})

test('unit constructors distinguish signed aggregates from stored operands', () => {
  for (const parse of [price, productId, receiptId, saleId, quantity]) {
    assert.equal(parse(1n), '1')
    for (const value of [0n, -1n, '01', BigInt(max) + 1n]) assert.throws(() => parse(value), Fault)
  }
  for (const parse of [totalQuantity, expense]) {
    assert.equal(parse(0n), '0')
    assert.throws(() => parse('-1'), Fault)
    assert.equal(parse(BigInt(max) + 1n), '9223372036854775808')
  }
  for (const parse of [money, basisPoints]) {
    assert.equal(parse(-1n), '-1')
    assert.throws(() => parse('-0'), Fault)
  }
  assert.throws(() => parseSale({ ...sale, commission: '9223372036854775808' }), Fault)
  assert.throws(() => parseSale({ ...sale, quantity: 1n }), Fault)
})
