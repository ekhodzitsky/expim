import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

import { parseError, parseReport, parseResult } from '@expim/contract'

import { fixture } from '../postgres/fixture.ts'
import { publishFixtureBackup, connect, receipt, sale as sample } from '../ledger/support.ts'
import { createApp } from '../../src/server/app.ts'

const sale = { ...sample, productId: '2' }

async function start(t: TestContext) {
  const db = await fixture(t)
  const app = await createApp(db)
  t.after(() => app.close())
  await app.listen(0, '127.0.0.1')
  const url = await app.getUrl()
  assert.equal(new URL(url).hostname, '127.0.0.1')
  const get = (route: string) => fetch(`${url}${route}`)
  const report = async () => parseReport(await (await get('/api/report')).json())
  return { db, get, report, url, send: sender(db.id) }
}

function sender(databaseId: string) {
  return (url: string, body: unknown, key = String(randomUUID())) => {
    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
        'X-Database-Id': databaseId,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  }
}
async function expectError(response: Response, status: number, code: string) {
  assert.equal(response.status, status)
  const error = parseError(await response.json())
  assert.equal(error.code, code)
  assert.doesNotMatch(error.message, /postgres|SELECT|Users\//i)
}

test('loopback report and bounded public surface', async (t) => {
  const { get, report } = await start(t)
  assert.equal((await report()).totals.profit, '161000')
  const day = await get('/api/report?from=2026-12-05&to=2026-12-05')
  assert.equal(day.headers.get('cache-control'), 'no-store')
  const snapshot = parseReport(await day.json())
  assert.equal(snapshot.totals.profit, '65000')
  assert.equal(snapshot.sales[0]?.allocations.length, 2)
  for (const filter of ['from=2026-12-05&to=2026-12-04', 'from=2026-02-29', 'to=1&to=2', 'sku=A']) {
    await expectError(await get(`/api/report?${filter}`), 400, 'invalid_request')
  }
  for (const route of [
    '/api/unknown',
    '/expim.dump',
    '/apps/api/src/main.ts',
    '/assets/missing.js',
  ]) {
    await expectError(await get(route), 404, 'not_found')
  }
})

for (const [route, body, profit] of [
  ['sales', sale, '160980'],
  ['receipts', receipt, '171000'],
] as const) {
  test(`${route} replay and key conflict`, async (t) => {
    const { url, report, send } = await start(t)
    const endpoint = `${url}/api/${route}`
    const key = randomUUID()
    const first = await send(endpoint, body, key)
    assert.equal(first.status, 201)
    const saved = parseResult(await first.json())
    const repeated = await send(endpoint, Object.fromEntries(Object.entries(body).reverse()), key)
    assert.equal(repeated.status, 200)
    assert.deepEqual(parseResult(await repeated.json()), saved)
    await expectError(await send(endpoint, { ...body, quantity: '2' }, key), 409, 'key_conflict')
    assert.equal((await report()).totals.profit, profit)
  })
}

test('validation runs before persistence', async (t) => {
  const { url, report, send } = await start(t)
  const before = await report()
  const endpoint = `${url}/api/sales`
  const key = randomUUID()
  await expectError(await send(endpoint, '{', key), 400, 'invalid_request')
  await expectError(await send(endpoint, { ...sale, sku: 'x' }, key), 400, 'invalid_request')
  await expectError(await send(endpoint, { ...sale, market: 'WB' }, key), 422, 'unknown_listing')
  for (const fields of [
    { date: '2026-04-31' },
    { quantity: 1 },
    { quantity: '1.0000000000000001' },
    { unitPrice: '0.101' },
  ]) {
    await expectError(await send(endpoint, { ...sale, ...fields }, key), 422, 'invalid_field')
  }
  const raw = JSON.stringify(sale).replace('"quantity":"1"', '"quantity":1.0000000000000001')
  await expectError(await send(endpoint, raw, key), 422, 'invalid_field')
  assert.deepEqual(await report(), before)
  assert.equal((await send(endpoint, sale, key)).status, 201)
})

test('streamed body limit and media type preserve command key', async (t) => {
  const { url, report, send } = await start(t)
  const endpoint = `${url}/api/sales`
  const key = randomUUID()
  const before = await report()
  const headers = { 'Idempotency-Key': key }
  await expectError(
    await fetch(endpoint, { method: 'POST', headers, body: '{}' }),
    415,
    'unsupported_type',
  )
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(16384))
      controller.enqueue(new Uint8Array(1))
      controller.close()
    },
  })
  const init = {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body,
    duplex: 'half',
  }
  const request = new Request(endpoint, init)
  assert.equal(request.headers.has('content-length'), false)
  await expectError(await fetch(request), 413, 'too_large')
  assert.deepEqual(await report(), before)
  assert.equal((await send(endpoint, sale, key)).status, 201)
})

test('historical shortage remains a refusal across stock changes', async (t) => {
  const { url, report, send } = await start(t)
  const before = await report()
  const key = randomUUID()
  const post = () =>
    send(`${url}/api/sales`, { ...sale, productId: '1', date: '2026-12-04', quantity: '2' }, key)
  await expectError(await post(), 409, 'insufficient_stock')
  assert.deepEqual(await report(), before)
  assert.equal((await send(`${url}/api/receipts`, receipt)).status, 201)
  await expectError(await post(), 409, 'insufficient_stock')
  const after = await report()
  assert.equal(after.totals.profit, '171000')
  assert.equal(after.stockValue, '380000')
})

test('stored corruption blocks report until explicit repair', async (t) => {
  const { db, get, report } = await start(t)
  await using sql = await connect(db.url)
  await sql.client.query('DELETE FROM allocations WHERE sale_id=4 AND receipt_id=1')
  await expectError(await get('/api/report'), 500, 'integrity_error')
  await db.rebuild(publishFixtureBackup)
  assert.equal((await report()).totals.profit, '161000')
})

test('HTTP accepts exactly 16 KiB, rejects extra bytes and malformed UTF-8 before writing', async (t) => {
  const { db, url, send } = await start(t)
  const endpoint = `${url}/api/receipts`
  const key = randomUUID()
  const body = JSON.stringify(receipt).padEnd(16384)
  await expectError(await send(endpoint, `${body} `, key), 413, 'too_large')
  const invalid = Buffer.from(JSON.stringify(receipt))
  invalid[invalid.indexOf('90000')] = 0xff
  const headers = {
    'Idempotency-Key': key,
    'X-Database-Id': db.id,
    'Content-Type': 'application/json',
  }
  await expectError(
    await fetch(endpoint, { method: 'POST', headers, body: invalid }),
    400,
    'invalid_request',
  )
  assert.equal((await send(endpoint, body, key)).status, 201)
})

test('row lock timeout maps to 503 and allows retry on the same key', async (t) => {
  const { db, url, send } = await start(t)
  const endpoint = `${url}/api/receipts`
  const key = randomUUID()
  await using lock = await connect(db.url)
  await lock.client.query('BEGIN; SELECT id FROM products WHERE id=1 FOR UPDATE')
  try {
    await expectError(await send(endpoint, receipt, key), 503, 'busy')
  } finally {
    await lock.client.query('ROLLBACK')
  }
  assert.equal((await send(endpoint, receipt, key)).status, 201)
})
