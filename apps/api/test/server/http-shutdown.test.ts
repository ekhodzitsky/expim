import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { request } from 'node:http'

import { createApp } from '../../src/server/app.ts'
import { HttpApp } from '../../src/server/http-app.ts'

test('shutdown bounds an incomplete POST without submitting it', { timeout: 6000 }, async (t) => {
  const record = t.mock.fn(async () => assert.fail('an incomplete request reached the ledger'))
  const id = randomUUID()
  const app = await createApp({
    id,
    record,
    report: async () => assert.fail(),
  })
  await app.listen(0, '127.0.0.1')
  const post = request(`${await app.getUrl()}/api/sales`, {
    method: 'POST',
    headers: {
      Expect: '100-continue',
      'Idempotency-Key': randomUUID(),
      'X-Database-Id': id,
      'Content-Type': 'application/json',
      'Content-Length': 64,
    },
  })
  t.after(() => {
    post.destroy()
  })
  // Wait for the server to accept the headers, then deliberately omit the remaining bytes.
  const accepted = once(post, 'continue')
  post.flushHeaders()
  await accepted
  const disconnected = once(post, 'error')
  post.write('{')
  await app.close()
  await disconnected
  assert.equal(record.mock.callCount(), 0)
})

test('shutdown lets an accepted request return its result', { timeout: 6000 }, async () => {
  const started = Promise.withResolvers<void>()
  const finish = Promise.withResolvers<void>()
  const id = randomUUID()
  const app = await createApp({
    id,
    report: async () => assert.fail(),
    async record() {
      started.resolve()
      await finish.promise
      return { ok: false, error: { code: 'key_conflict', message: 'Повтор' } }
    },
  })
  await app.listen(0, '127.0.0.1')
  const response = fetch(`${await app.getUrl()}/api/sales`, {
    method: 'POST',
    headers: {
      'Idempotency-Key': randomUUID(),
      'X-Database-Id': id,
      'Content-Type': 'application/json',
    },
    body: '{}',
  })
  await started.promise
  const closing = app.close()
  setImmediate(finish.resolve)
  assert.equal((await response).status, 409)
  await closing
})

test('Hono serves only the public entry and asset subtree', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'expim-http-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'assets', 'sub'), { recursive: true })
  writeFileSync(join(root, 'index.html'), 'entry')
  writeFileSync(join(root, 'assets', 'sample.js'), 'sample')
  writeFileSync(join(root, 'assets', 'index.html'), 'asset entry')
  writeFileSync(join(root, 'assets', 'sub', 'index.html'), 'nested index')
  writeFileSync(join(root, 'private.txt'), 'hidden')
  const app = await createApp(
    {
      id: randomUUID(),
      report: async () => assert.fail(),
      record: async () => assert.fail(),
    },
    { root },
  )
  t.after(() => app.close())
  assert.ok(app instanceof HttpApp)
  await app.listen(0, '127.0.0.1')
  const base = await app.getUrl()
  const entry = await fetch(base)
  assert.match(entry.headers.get('content-type') ?? '', /text\/html/)
  assert.equal(await entry.text(), 'entry')
  const asset = await fetch(`${base}/assets/sample.js`)
  assert.match(asset.headers.get('content-type') ?? '', /javascript/)
  assert.equal(await asset.text(), 'sample')
  assert.equal((await fetch(`${base}/assets/`)).status, 404)
  assert.equal((await fetch(`${base}/assets/index.html`)).status, 404)
  assert.equal((await fetch(`${base}/assets/INDEX.HTML`)).status, 404)
  assert.equal((await fetch(`${base}/assets/sub`)).status, 404)
  assert.equal((await fetch(`${base}/private.txt`)).status, 404)
  assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404)
  assert.equal((await fetch(`${base}/assets/%5Cfoo`)).status, 404)
  assert.equal((await fetch(`${base}/assets/%E0%A4%A`)).status, 404)
})
