import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { Client } from 'pg'

import { PostgresTls } from '../src/postgres/postgres-tls.ts'
import { TLS_ERROR } from '../src/postgres/postgres-tls-constants.ts'

const base = 'postgresql://test:secret@db.example.invalid/ledger'
for (const mode of ['verify-full', 'require', 'prefer', 'verify-ca']) {
  test(`pg 8 and libpq verify CA and hostname for ${mode}`, () => {
    const tls = new PostgresTls(`${base}?sslmode=${mode}&sslrootcert=system&sslnegotiation=direct`)
    const config = tls.client()
    const client = new Client(config)
    assert.equal(client.host, 'db.example.invalid')
    assert.ok(typeof config.ssl === 'object')
    assert.equal(config.ssl.rejectUnauthorized, true)
    assert.equal(config.ssl.checkServerIdentity, undefined)
    assert.equal(config.sslnegotiation, 'direct')
    assert.deepEqual(tls.libpq(false), {
      PGSSLMODE: 'verify-full',
      PGSSLROOTCERT: 'system',
      PGSSLNEGOTIATION: 'direct',
    })
  })
}

test('explicit disable stays disabled for both clients', () => {
  const tls = new PostgresTls(`${base}?sslmode=disable`)
  assert.equal(new Client(tls.client()).ssl, false)
  assert.deepEqual(tls.libpq(false), { PGSSLMODE: 'disable' })
})

test('custom CA and client identity stay local and out of the connection URL', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'expim tls-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const url = new URL(base)
  const files = { sslrootcert: 'root', sslcert: 'cert', sslkey: 'key' }
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(dir, value), value)
    url.searchParams.set(name, join(dir, value))
  }
  const tls = new PostgresTls(url.href)
  const config = tls.client()
  assert.equal(config.connectionString, base)
  assert.ok(typeof config.ssl === 'object')
  assert.deepEqual(config.ssl.ca, Buffer.from('root'))
  assert.deepEqual(config.ssl.key, Buffer.from('key'))
  assert.deepEqual(config.ssl.cert, Buffer.from('cert'))
  assert.deepEqual(tls.libpq(true), {
    PGSSLMODE: 'verify-full',
    PGSSLNEGOTIATION: 'postgres',
    PGSSLROOTCERT: join(dir, 'root'),
    PGSSLCERT: join(dir, 'cert'),
    PGSSLKEY: join(dir, 'key'),
  })
  assert.throws(() => tls.libpq(false), { message: TLS_ERROR.docker })
})

test('unsupported TLS settings fail before connection without logging credentials', () => {
  for (const params of [
    'sslmode=no-verify',
    'sslmode=require&uselibpqcompat=true',
    'sslmode=allow',
    'sslmode=disable&sslrootcert=system',
    'sslmode=disable&sslnegotiation=direct',
    'sslmode=disable&sslmode=verify-full',
    'ssl=true&sslmode=disable',
    'sslcert=only',
    'sslcrl=unknown',
    'SSLMode=verify-full',
  ]) {
    assert.throws(() => new PostgresTls(`${base}?${params}`), { message: TLS_ERROR.unsupported })
  }
})
