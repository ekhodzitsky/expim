import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ERROR, ERROR_STATUS, REFUSAL_ERRORS, STATUS } from '../src/constants.ts'

test('every error code has exactly one HTTP status', () => {
  assert.deepEqual(Object.keys(ERROR_STATUS).sort(), Object.values(ERROR).sort())
  assert.equal(ERROR_STATUS[ERROR.invalidRequest], STATUS.badRequest)
  assert.equal(ERROR_STATUS[ERROR.insufficientStock], STATUS.conflict)
  assert.equal(ERROR_STATUS[ERROR.busy], STATUS.serviceUnavailable)
})

test('client-classified refusals are a subset of known error codes', () => {
  for (const code of REFUSAL_ERRORS) assert.ok(Object.hasOwn(ERROR_STATUS, code))
})
