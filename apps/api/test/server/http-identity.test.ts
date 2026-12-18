import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'

import { parseReport, parseResult, parseError } from '@expim/contract'

import type { Ledger } from '../../src/server/server-types.ts'
import { Database } from '../../src/postgres/database.ts'
import { createApp } from '../../src/server/app.ts'
import { receipt, sale as sample } from '../ledger/support.ts'
import { fixture, temporaryDatabase } from '../postgres/fixture.ts'

const sale = { ...sample, productId: '2' }

async function host(t: TestContext, initial: Ledger) {
  let app = await createApp(initial)
  t.after(() => app.close())
  await app.listen(0, '127.0.0.1')
  const url = await app.getUrl()
  async function restart(db: Ledger) {
    await app.close()
    app = await createApp(db)
    await app.listen(Number(new URL(url).port), '127.0.0.1')
    assert.equal(await app.getUrl(), url)
  }
  return { url, restart }
}

class RestoreFixture {
  private readonly cwd = mkdtempSync(join(tmpdir(), 'expim-restore-'))
  private readonly cli = fileURLToPath(new URL('../../tools/db.ts', import.meta.url))
  private readonly container: string

  constructor(t: TestContext) {
    const container = process.env.TEST_PG_CONTAINER
    assert.ok(container)
    this.container = container
    t.after(() => rmSync(this.cwd, { recursive: true, force: true }))
  }

  command(url: string, args: string[], status = 0) {
    const result = spawnSync(process.execPath, [this.cli, ...args], {
      cwd: this.cwd,
      env: { ...process.env, DATABASE_URL: url, EXPIM_PG_CONTAINER: this.container },
      encoding: 'utf8',
      timeout: 30000,
    })
    assert.equal(result.status, status, result.stderr)
  }

  restore(url: string) {
    const directory = join(this.cwd, 'backups')
    const [archive] = readdirSync(directory)
    assert.ok(archive)
    const database = new URL(url).pathname.slice(1)
    const result = spawnSync(
      'docker',
      [
        'exec',
        '-i',
        this.container,
        'pg_restore',
        '--single-transaction',
        '--username',
        'postgres',
        '--dbname',
        database,
      ],
      { input: readFileSync(join(directory, archive)), encoding: 'utf8', timeout: 30000 },
    )
    assert.equal(result.status, 0, result.stderr)
  }
}

function client(base: string, route: string, body: unknown) {
  const key = randomUUID()
  const read = async () =>
    parseReport(
      await (await fetch(`${base}/api/report`, { headers: { Connection: 'close' } })).json(),
    )
  const write = (id?: string) =>
    fetch(`${base}/api/${route}`, {
      method: 'POST',
      headers: {
        Connection: 'close',
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
        ...(id === undefined ? {} : { 'X-Database-Id': id }),
      },
      body: JSON.stringify(body),
    })
  return { read, write }
}

test('activating a restored archive invalidates old UUIDs and preserves the snapshot journal', async (t) => {
  const first = await fixture(t)
  const target = await temporaryDatabase()
  const restored = new Database(target.url)
  t.after(() => restored.close().finally(target.drop))
  const archive = new RestoreFixture(t)
  const { url, restart } = await host(t, first)
  const saved = client(url, 'receipts', receipt)
  const late = client(url, 'receipts', receipt)
  const accepted = await saved.write(first.id)
  assert.equal(accepted.status, 201)
  const expected = await saved.read()
  archive.command(first.url, ['backup'])
  assert.equal((await late.write(first.id)).status, 201)
  archive.restore(target.url)
  archive.command(target.url, ['activate-restored', randomUUID()], 1)
  archive.command(target.url, ['activate-restored', first.id])
  archive.command(target.url, ['activate-restored', first.id], 1)
  await restored.initialize()
  await restart(restored)
  assert.notEqual(restored.id, first.id)
  const stale = await late.write(first.id)
  assert.equal(stale.status, 409)
  assert.equal(parseError(await stale.json()).code, 'database_mismatch')
  const replay = await saved.write(restored.id)
  assert.equal(replay.status, 200)
  assert.deepEqual(parseResult(await replay.json()), parseResult(await accepted.json()))
  assert.deepEqual(await saved.read(), { ...expected, databaseId: restored.id })
})

for (const [route, body] of [
  ['sales', sale],
  ['receipts', receipt],
] as const) {
  test(`${route} replay cannot move to another ledger at the same address`, async (t) => {
    const first = await fixture(t)
    const second = await fixture(t)
    const { url, restart } = await host(t, first)
    const { read, write } = client(url, route, body)
    const original = await read()
    assert.equal((await write()).status, 400)
    assert.equal((await write('not-uuid')).status, 400)
    const saved = await write(original.databaseId)
    assert.equal(saved.status, 201)
    await restart(second)
    const before = await read()
    assert.notEqual(before.databaseId, original.databaseId)
    const conflict = await write(original.databaseId)
    assert.equal(conflict.status, 409)
    assert.equal(parseError(await conflict.json()).code, 'database_mismatch')
    assert.deepEqual(await read(), before)
    await restart(first)
    const replay = await write(original.databaseId)
    assert.equal(replay.status, 200)
    assert.deepEqual(parseResult(await replay.json()), parseResult(await saved.json()))
  })
}
