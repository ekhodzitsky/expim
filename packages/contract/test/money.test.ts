import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  Fault,
  money,
  basisPoints,
  parseRubles,
  roundDiv,
  ratio,
  formatMoney,
  formatBp,
} from '../src/index.ts'

test('decimal inputs never round silently', () => {
  for (const [value, digits] of Object.entries({
    '599,90': '59990',
    '0,10': '10',
    '0.1': '10',
    '0': '0',
    '0.01': '1',
    '92233720368547758.07': '9223372036854775807',
  })) {
    assert.equal(parseRubles(value), digits)
  }
  for (const value of [
    '0,105',
    '1.',
    '-1',
    '1e1',
    ' 0',
    '92233720368547758.08',
    '90071992500000.901',
  ]) {
    assert.throws(() => parseRubles(value), Fault)
  }
})

test('financial formatting preserves kopecks above Number safe range', () => {
  assert.equal(
    formatMoney(money('9007199250000090')).replaceAll('\u00a0', ' '),
    '90 071 992 500 000,90 ₽',
  )
  assert.equal(formatMoney(money('-20')), '−0,20 ₽')
  assert.equal(formatMoney(money('0')), '0 ₽')
  assert.equal(formatBp(basisPoints('2000')), '20,00 %')
  assert.equal(formatBp(null), '—')
})

test('ratios round exact halves away from zero and avoid floating point', () => {
  assert.equal(ratio(1n, 32n), '313')
  assert.equal(ratio(-1n, 32n), '-313')
  assert.equal(ratio(1n, 0n), null)
  assert.equal(ratio(1n, -1n), null)
  assert.equal(ratio(161000n, 690000n), '2333')
  assert.equal(ratio(9223372036854775807n, 1n), '92233720368547758070000')
  assert.equal(roundDiv(85000n, 3n), 28333n)
  assert.equal(roundDiv(-1n, 2n), -1n)
  assert.throws(() => roundDiv(1n, 0n), RangeError)
})
