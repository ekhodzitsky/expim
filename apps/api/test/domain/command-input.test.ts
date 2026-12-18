import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ERROR, KIND, MESSAGE } from '@expim/contract/constants'

import { CommandInput } from '../../src/domain/command-input.ts'
import { DEMO_KEY } from '../../src/domain/constants.ts'
import type { Request, ValidationRefusal } from '../../src/domain/types.ts'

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
const invalidRequest = {
  ok: false,
  error: { code: ERROR.invalidRequest, message: MESSAGE.invalidRequest },
} as const

function accepted(result: Request | ValidationRefusal): Request {
  if ('ok' in result) assert.fail(result.error.message)
  return result
}

function refused(result: Request | ValidationRefusal, error: ValidationRefusal['error']): void {
  assert.deepEqual(result, { ok: false, error })
}

test('prepare returns checked commands with a canonical payload', () => {
  const arrival = accepted(CommandInput.prepare('arrival', { kind: KIND.receipt, input: receipt }))
  assert.equal(arrival.key, 'arrival')
  assert.equal(
    arrival.payload,
    '{"date":"2026-12-02","productId":"1","quantity":"1","unitCost":"90000"}',
  )
  assert.deepEqual(arrival.input, receipt)

  const order = accepted(CommandInput.prepare('order', { kind: KIND.sale, input: sale }))
  assert.equal(
    order.payload,
    '{"ads":"0","commission":"10","date":"2026-12-08","logistics":"0","market":"Ozon","productId":"2","quantity":"1","unitPrice":"59990"}',
  )
  assert.deepEqual(order.input, sale)
})

test('payload canonicalization does not depend on JSON field order', () => {
  const reordered = Object.fromEntries(Object.entries(receipt).reverse())
  const first = accepted(CommandInput.prepare('first', { kind: KIND.receipt, input: receipt }))
  const second = accepted(CommandInput.prepare('second', { kind: KIND.receipt, input: reordered }))
  assert.equal(second.payload, first.payload)
})

test('prepare rejects empty and reserved keys before decoding the command', () => {
  for (const key of ['', ...Object.values(DEMO_KEY)]) {
    refused(CommandInput.prepare(key, { kind: KIND.receipt, input: receipt }), invalidRequest.error)
  }
  // @ts-expect-error A JS caller may pass a key that is not a string.
  refused(CommandInput.prepare(1, { kind: KIND.receipt, input: receipt }), invalidRequest.error)
  refused(CommandInput.prepare('', { kind: KIND.receipt, input: {} }), invalidRequest.error)
})

test('prepare rejects an unknown or missing kind without reading the body', () => {
  // @ts-expect-error Simulate an untyped caller that supplies an unknown kind.
  const unknown = CommandInput.prepare('unknown', { kind: 'unknown', input: receipt })
  refused(unknown, invalidRequest.error)
  // @ts-expect-error A missing request body reaches the validation boundary.
  refused(CommandInput.prepare('missing', undefined), invalidRequest.error)
})

test('prepare returns validation refusals for malformed commands', () => {
  refused(
    CommandInput.prepare('zero', { kind: KIND.receipt, input: { ...receipt, quantity: '0' } }),
    { code: ERROR.invalidField, field: 'quantity', message: MESSAGE.invalidField },
  )
  refused(
    CommandInput.prepare('huge', {
      kind: KIND.sale,
      input: { ...sale, unitPrice: '9223372036854775808' },
    }),
    { code: ERROR.outOfRange, field: 'unitPrice', message: MESSAGE.outOfRange },
  )
  refused(
    CommandInput.prepare('missing-cost', {
      kind: KIND.receipt,
      input: { date: receipt.date, productId: receipt.productId, quantity: receipt.quantity },
    }),
    { code: ERROR.invalidField, field: 'unitCost', message: MESSAGE.invalidField },
  )
  refused(
    CommandInput.prepare('extra', { kind: KIND.receipt, input: { ...receipt, sku: 'X' } }),
    invalidRequest.error,
  )
})
