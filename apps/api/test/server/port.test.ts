import assert from 'node:assert/strict'
import { test } from 'node:test'

import { InvalidPortError } from '../../src/server/invalid-port-error.ts'
import { parsePort } from '../../src/server/port.ts'

test('parsePort accepts the port range and rejects invalid values', () => {
  assert.equal(parsePort(undefined), 3000)
  assert.equal(parsePort('0'), 0)
  assert.equal(parsePort('65535'), 65535)
  assert.throws(() => parsePort('0', false), InvalidPortError)
  assert.throws(() => parsePort('65536'), InvalidPortError)
  assert.throws(() => parsePort(' 80'), InvalidPortError)
})
