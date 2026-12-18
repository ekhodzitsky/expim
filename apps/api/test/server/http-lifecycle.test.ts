import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

import { createApp } from '../../src/server/app.ts'
import { ServerShutdown } from '../../src/server/server-shutdown.ts'
import { FAILURE_EVENT, FAILURE_REASON, STAGE } from '../../src/server/server-constants.ts'

function silentLedger() {
  return {
    id: randomUUID(),
    report: async () => assert.fail('unexpected report'),
    record: async () => assert.fail('unexpected write'),
  }
}

test('HttpApp rejects a failed bind and guards its listener lifecycle', async (t) => {
  const first = await createApp(silentLedger())
  const second = await createApp(silentLedger())
  const unbound = await createApp(silentLedger())
  await assert.rejects(unbound.getUrl(), /not listening/)
  await unbound.close()
  await first.listen(0, '127.0.0.1')
  t.after(() => first.close())
  const port = Number(new URL(await first.getUrl()).port)
  await assert.rejects(second.listen(port, '127.0.0.1'), /EADDRINUSE/)
  await assert.rejects(second.getUrl(), /not listening/)
  await assert.rejects(first.listen(0, '127.0.0.1'), /already listening/)
})

test('ServerShutdown shares one drain and reports a failed release', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  const previous = process.exitCode
  t.after(() => {
    process.exitCode = previous
  })
  const shutdown = new ServerShutdown(async () => {
    throw new Error('release failed')
  }, 1000)
  await Promise.all([shutdown.close(), shutdown.close()])
  assert.equal(process.exitCode, 1)
  assert.equal(log.mock.callCount(), 1)
  assert.deepEqual(JSON.parse(String(log.mock.calls[0]?.arguments[0])), {
    event: FAILURE_EVENT,
    stage: STAGE.shutdown,
    reason: FAILURE_REASON.unknown,
  })
})
