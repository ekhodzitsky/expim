import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { createApp } from '../../src/server/app.ts'
import type { Ledger } from '../../src/server/server-types.ts'

const ORIGIN = 'https://web.example'

function ledger(): Ledger {
  return {
    id: randomUUID(),
    report: async () => assert.fail('unexpected report'),
    record: async () => assert.fail('unexpected write'),
  }
}

test('the allowed web origin receives CORS preflight and response headers', async (t) => {
  const app = await createApp(ledger(), {
    root: join(tmpdir(), `expim-missing-${randomUUID()}`),
    allowedOrigin: ORIGIN,
  })
  t.after(() => app.close())
  await app.listen(0, '127.0.0.1')
  const url = await app.getUrl()
  const preflight = await fetch(`${url}/api/sales`, {
    method: 'OPTIONS',
    headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST' },
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('cache-control'), 'no-store')
  assert.equal(preflight.headers.get('access-control-allow-origin'), ORIGIN)
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS')
  assert.equal(
    preflight.headers.get('access-control-allow-headers'),
    'Content-Type, Idempotency-Key, X-Database-Id',
  )
  assert.equal(preflight.headers.get('vary'), 'Origin')
  const response = await fetch(`${url}/api/missing`, { headers: { Origin: ORIGIN } })
  assert.equal(response.status, 404)
  assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN)
})

test('other origins do not receive CORS headers', async (t) => {
  const app = await createApp(ledger(), {
    root: join(tmpdir(), `expim-missing-${randomUUID()}`),
    allowedOrigin: ORIGIN,
  })
  t.after(() => app.close())
  await app.listen(0, '127.0.0.1')
  const url = await app.getUrl()
  const response = await fetch(`${url}/api/missing`, {
    headers: { Origin: 'https://other.example' },
  })
  assert.equal(response.headers.get('access-control-allow-origin'), null)
  const preflight = await fetch(`${url}/api/sales`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://other.example' },
  })
  assert.equal(preflight.status, 404)
  assert.equal(preflight.headers.get('access-control-allow-origin'), null)
})
