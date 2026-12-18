import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { Client, escapeLiteral } from 'pg'

import { fixture } from './postgres/fixture.ts'

const tool = fileURLToPath(new URL('../tools/db.ts', import.meta.url))

class Maintenance {
  readonly cwd = mkdtempSync(join(tmpdir(), 'expim-cli-'))
  readonly directory = join(this.cwd, 'backups')
  readonly url: string
  constructor(t: TestContext, url: string) {
    this.url = url
    t.after(() => rmSync(this.cwd, { recursive: true, force: true }))
  }

  run(command: string, ok = true, overrides: NodeJS.ProcessEnv = {}) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [tool, command], {
      cwd: this.cwd,
      env: {
        ...process.env,
        DATABASE_URL: this.url,
        EXPIM_PG_CONTAINER: process.env.TEST_PG_CONTAINER,
        EXPIM_ARCHIVE_TIMEOUT_MS: undefined,
        ...overrides,
      },
      encoding: 'utf8',
      timeout: 30000,
    })
    assert.equal(status, ok ? 0 : 1, `${stderr}${stdout}`)
    return `${stdout}${stderr}`
  }

  async query(sql: string) {
    const client = new Client(this.url)
    try {
      await client.connect()
      return await client.query(sql)
    } finally {
      await client.end()
    }
  }

  files() {
    return existsSync(this.directory)
      ? readdirSync(this.directory).map((file) => join(this.directory, file))
      : []
  }
}

test('invalid input cannot expose a connection string or create a snapshot', (t) => {
  const missing = new Maintenance(t, '')
  assert.match(missing.run('verify', false), /DATABASE_URL/)
  const invalid = new Maintenance(t, 'postgresql://user:never-print-this@invalid:bad/database')
  assert.doesNotMatch(invalid.run('backup', false), /never-print-this/)
  assert.match(invalid.run('unknown', false), /verify\|backup\|rebuild/)
  const tls = new Maintenance(t, 'postgresql://user:never-print-this@invalid/db?sslmode=no-verify')
  const result = tls.run('backup', false)
  assert.match(result, /параметры TLS/)
  assert.doesNotMatch(result, /never-print-this/)
  assert.deepEqual(invalid.files(), [])
})

test('verified backups are private, readable custom archives and never overwrite a previous file', async (t) => {
  const cli = new Maintenance(t, (await fixture(t)).url)
  cli.run('verify')
  cli.run('backup')
  const [file] = cli.files()
  assert.ok(file)
  const before = readFileSync(file)
  assert.equal(before.subarray(0, 5).toString(), 'PGDMP')
  assert.equal(statSync(file).mode & 0o777, 0o600)
  cli.run('backup')
  assert.deepEqual(readFileSync(file), before)
  assert.equal(cli.files().length, 2)
})

test('backup failure leaves damaged FIFO untouched, successful rebuild saves a snapshot first', async (t) => {
  const cli = new Maintenance(t, (await fixture(t)).url)
  const sql = 'SELECT * FROM expim.allocations ORDER BY sale_id,receipt_id'
  const original = await cli.query(sql)
  await cli.query('DELETE FROM expim.allocations WHERE sale_id=4')
  const broken = await cli.query(sql)
  assert.notDeepEqual(broken.rows, original.rows)
  cli.run('verify', false)
  cli.run('backup', false)
  cli.run('rebuild', false, { EXPIM_PG_CONTAINER: '--invalid-container' })
  assert.deepEqual(cli.files(), [])
  assert.deepEqual((await cli.query(sql)).rows, broken.rows)
  cli.run('rebuild')
  assert.equal(cli.files().length, 1)
  assert.deepEqual((await cli.query(sql)).rows, original.rows)
  cli.run('verify')
})

function stalledTools(cwd: string, docker: boolean) {
  const executable = docker
    ? 'case "$*" in *" timeout --signal=KILL "*" pg_dump "*) ;; *) exit 2 ;; esac'
    : 'if [ "$1" = "--version" ]; then echo "pg_dump (PostgreSQL) 19.0"; exit; fi'
  for (const name of docker ? ['docker'] : ['pg_dump', 'pg_restore']) {
    writeFileSync(join(cwd, name), `#!/bin/sh\n${executable}\ntrap '' TERM\nexec sleep 10\n`, {
      mode: 0o700,
    })
  }
}

for (const docker of [false, true]) {
  test(`stalled ${docker ? 'Docker' : 'local'} archive aborts repair and releases locks`, async (t) => {
    const cli = new Maintenance(t, (await fixture(t)).url)
    const sql = 'SELECT * FROM expim.allocations ORDER BY sale_id,receipt_id'
    await cli.query('DELETE FROM expim.allocations WHERE sale_id=4')
    const broken = await cli.query(sql)
    stalledTools(cli.cwd, docker)
    const result = cli.run('rebuild', false, {
      PATH: `${cli.cwd}:${process.env.PATH}`,
      EXPIM_PG_CONTAINER: docker ? process.env.TEST_PG_CONTAINER : '',
      EXPIM_ARCHIVE_TIMEOUT_MS: '1000',
    })
    assert.match(result, /Истекло время/)
    assert.deepEqual(cli.files(), [])
    assert.deepEqual((await cli.query(sql)).rows, broken.rows)
    await cli.query('BEGIN; LOCK TABLE expim.products IN ROW EXCLUSIVE MODE NOWAIT; ROLLBACK')
  })
}

test('dump and successive restore checks share the archive timeout', async (t) => {
  const cli = new Maintenance(t, (await fixture(t)).url)
  const probe = 'if [ "$1" = "--version" ]; then echo "pg_dump (PostgreSQL) 19.0"; exit; fi'
  writeFileSync(join(cli.cwd, 'pg_dump'), `#!/bin/sh\n${probe}\nexec sleep 0.6\n`, { mode: 0o700 })
  writeFileSync(
    join(cli.cwd, 'pg_restore'),
    `#!/bin/sh\n${probe}\ntouch "restore$1"\nexec sleep 0.6\n`,
    { mode: 0o700 },
  )
  const result = cli.run('rebuild', false, {
    PATH: `${cli.cwd}:${process.env.PATH}`,
    EXPIM_PG_CONTAINER: '',
    EXPIM_ARCHIVE_TIMEOUT_MS: '1500',
  })
  assert.match(result, /Истекло время/)
  assert.ok(existsSync(join(cli.cwd, 'restore--list')))
  assert.deepEqual(cli.files(), [])
})

test('invalid primary facts prevent all maintenance commands, including rebuild', async (t) => {
  const cli = new Maintenance(t, (await fixture(t)).url)
  await cli.query('UPDATE expim.receipts SET unit_cost=1 WHERE operation_id=2')
  for (const action of ['verify', 'backup', 'rebuild']) cli.run(action, false)
  assert.deepEqual(cli.files(), [])
})

test('maintenance never initializes an absent schema', async (t) => {
  const cli = new Maintenance(t, (await fixture(t)).url)
  await cli.query('DROP SCHEMA expim CASCADE')
  for (const action of ['verify', 'backup', 'rebuild']) cli.run(action, false)
  assert.equal((await cli.query("SELECT 1 FROM pg_namespace WHERE nspname='expim'")).rowCount, 0)
})

test('backup exposes the verified snapshot only while writers are excluded', async (t) => {
  const db = await fixture(t)
  const importer = new Client(db.url)
  await importer.connect()
  try {
    let exported: string | undefined
    await db.backup(async ({ id, token }) => {
      exported = token
      assert.equal(id, db.id)
      await importer.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
      await importer.query(`SET TRANSACTION SNAPSHOT ${escapeLiteral(token)}`)
      const { rows } = await importer.query('SELECT uuid FROM expim.ledger_identity')
      assert.deepEqual(rows, [{ uuid: id }])
      await assert.rejects(
        importer.query('LOCK TABLE expim.receipts IN ROW EXCLUSIVE MODE NOWAIT'),
        { code: '55P03' },
      )
      await importer.query('ROLLBACK')
    })
    assert.ok(exported)
    await importer.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
    await assert.rejects(importer.query(`SET TRANSACTION SNAPSHOT ${escapeLiteral(exported)}`), {
      code: '42704',
    })
  } finally {
    await importer.end()
  }
})
