import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isContention } from '../src/postgres/storage-error.ts'

test('contention follows error causes without looping on a cycle', () => {
  const first = new Error('first')
  const second = new Error('second', { cause: first })
  first.cause = second
  assert.equal(isContention(first), false)
  assert.equal(isContention(new Error('wrapped', { cause: second })), false)
})

test('contention finds a retry code through a wrapped error', () => {
  const driver = Object.assign(new Error('driver'), { code: '40001' })
  assert.equal(isContention(new Error('wrapper', { cause: driver })), true)
})
