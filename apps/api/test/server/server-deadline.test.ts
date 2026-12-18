import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

import { Transactions } from '../../src/postgres/transactions.ts'
import { createApp } from '../../src/server/app.ts'
import { failureReason } from '../../src/server/diagnostic.ts'
import { InvalidPortError } from '../../src/server/invalid-port-error.ts'
import { parsePort } from '../../src/server/port.ts'
import { fixture } from '../postgres/fixture.ts'

test('shutdown exits with a safe diagnostic if accepted work does not drain', () => {
  const shutdownModule = new URL('../../src/server/server-shutdown.ts', import.meta.url).href
  const script = `
    import { ServerShutdown } from '${shutdownModule}'
    new ServerShutdown(() => new Promise(() => {}), 50).listen()
    process.kill(process.pid, 'SIGTERM')
    setInterval(() => {}, 100)
  `
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    timeout: 5000,
  })
  assert.equal(result.error, undefined)
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.match(result.stderr, /"stage":"shutdown","reason":"shutdown_deadline"/)
})

test('unexpected HTTP failures log a safe category and preserve the public response', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const secret = 'fixture connection credentials'
  const app = await createApp({
    id: randomUUID(),
    async record() {
      assert.fail('unexpected write')
    },
    async report() {
      const error = Object.assign(new Error(secret), { code: secret })
      throw error
    },
  })
  t.after(() => app.close())
  await app.listen(0, '127.0.0.1')
  const response = await fetch(`${await app.getUrl()}/api/report`)
  assert.equal(response.status, 500)
  assert.deepEqual(await response.json(), {
    code: 'internal_error',
    message: 'Не удалось обработать запрос.',
  })
  assert.equal(log.mock.callCount(), 1)
  assert.deepEqual(log.mock.calls[0]?.arguments, [
    '{"event":"expim.failure","stage":"http_request","reason":"unexpected_error"}',
  ])
})

test('startup reason allowlist separates listener and database failures', () => {
  assert.equal(
    failureReason(Object.assign(new Error('private details'), { code: 'EADDRINUSE' })),
    'port_in_use',
  )
  assert.equal(
    failureReason(
      new Error('wrapper', {
        cause: Object.assign(new Error('private details'), { code: '28P01' }),
      }),
    ),
    'database_authentication',
  )
})

test('HTTP transactions apply their own SQL deadlines and roll back a timed-out statement', async (t) => {
  const db = await fixture(t)
  const transactions = new Transactions(db.url)
  try {
    await transactions.requestSnapshot(async (client) => {
      const { rows } = await client.query(
        "SELECT current_setting('statement_timeout') AS statement, current_setting('transaction_timeout') AS transaction",
      )
      assert.deepEqual(rows, [{ statement: '10s', transaction: '12s' }])
    })
    await assert.rejects(
      transactions.requestWrite(async (client) => {
        await client.query("INSERT INTO products(name) VALUES ('Timeout')")
        await client.query("SET LOCAL statement_timeout TO '50ms'")
        await client.query('SELECT pg_sleep(1)')
      }),
      { code: 'busy' },
    )
    await transactions.snapshot(async (client) => {
      const { rows } = await client.query("SELECT name FROM products WHERE name = 'Timeout'")
      assert.deepEqual(rows, [])
      assert.deepEqual((await client.query('SHOW transaction_timeout')).rows, [
        { transaction_timeout: '0' },
      ])
    })
  } finally {
    await transactions.close()
  }
})

test('parsePort failures are classified by error type, not message text', () => {
  assert.throws(() => parsePort('no'), InvalidPortError)
  let error: unknown
  try {
    parsePort('no')
  } catch (caught) {
    error = caught
  }
  assert.equal(failureReason(error), 'invalid_port')
})
