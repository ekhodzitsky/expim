import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'

import { Client } from 'pg'
import { isRecord } from '@expim/contract/decode'

import { PostgresTls } from '../src/postgres/postgres-tls.ts'
import { parsePort } from '../src/server/port.ts'

import {
  DOCKER,
  LOCAL_ENV,
  ENV_MODE,
  SECRET_BYTES,
  PROJECT_DB,
  COMPOSE_PROBE_PASSWORD,
  ENCODING,
  LOCAL_URL,
  LOCAL_DB_MISMATCH,
  LOCAL_DB_UNAVAILABLE,
  LOCAL_DB_CONNECTION_TIMEOUT_MS,
  LOCAL_DOWN,
} from './constants.ts'

function composePort() {
  // Resolve Compose's port even on first run, before the real password exists.
  const text = execFileSync(DOCKER, ['compose', 'config', '--format', 'json'], {
    env: { ...process.env, POSTGRES_PASSWORD: COMPOSE_PROBE_PASSWORD },
    encoding: ENCODING,
  })
  const config: unknown = JSON.parse(text)
  if (!isRecord(config) || !isRecord(config.services) || !isRecord(config.services.db)) {
    throw new Error(LOCAL_DB_MISMATCH)
  }
  const ports: unknown = config.services.db.ports
  const mapping: unknown = Array.isArray(ports) ? ports[0] : undefined
  if (!isRecord(mapping) || typeof mapping.published !== 'string') {
    throw new Error(LOCAL_DB_MISMATCH)
  }
  return parsePort(mapping.published, false)
}

function createEnv(port: number) {
  if (existsSync(LOCAL_ENV)) return
  const password = process.env.POSTGRES_PASSWORD ?? randomBytes(SECRET_BYTES).toString('hex')
  const url = new URL(`postgresql://${PROJECT_DB}@${LOCAL_URL}:${port}/${PROJECT_DB}`)
  url.password = password
  writeFileSync(
    LOCAL_ENV,
    `POSTGRES_PASSWORD=${JSON.stringify(password)}\nDATABASE_URL=${url.href}\nEXPIM_PG_PORT=${port}\n`,
    {
      flag: 'wx',
      mode: ENV_MODE,
    },
  )
}

function localClient(url: URL, port: number) {
  const client = new Client({
    ...new PostgresTls(url.href).client(),
    connectionTimeoutMillis: LOCAL_DB_CONNECTION_TIMEOUT_MS,
    query_timeout: LOCAL_DB_CONNECTION_TIMEOUT_MS,
  })
  if (client.host !== LOCAL_URL || client.port !== port || client.database !== PROJECT_DB) {
    throw new Error(LOCAL_DB_MISMATCH)
  }
  return client
}

async function probe(client: Client) {
  try {
    await client.connect()
    await client.query('SELECT 1')
  } catch {
    throw new Error(LOCAL_DB_UNAVAILABLE)
  } finally {
    await client.end()
  }
}

async function run() {
  const [, , action] = process.argv
  if (existsSync(LOCAL_ENV)) loadEnvFile(LOCAL_ENV)
  if (action === LOCAL_DOWN) {
    execFileSync(DOCKER, ['compose', 'down'], { stdio: 'inherit' })
    return
  }
  const port = composePort()
  createEnv(port)
  loadEnvFile(LOCAL_ENV)
  const url = URL.parse(process.env.DATABASE_URL ?? '')
  // This command provisions a local container. Do not probe a different database.
  if (
    !url ||
    url.hostname !== LOCAL_URL ||
    Number(url.port) !== port ||
    url.pathname !== `/${PROJECT_DB}`
  ) {
    throw new Error(LOCAL_DB_MISMATCH)
  }
  const client = localClient(url, port)
  execFileSync(DOCKER, ['compose', 'up', '-d', '--wait', 'db'], { stdio: 'inherit' })
  await probe(client)
}

try {
  await run()
} catch (error) {
  const known = [LOCAL_DB_MISMATCH, LOCAL_DB_UNAVAILABLE]
  console.error(
    error instanceof Error && known.includes(error.message) ? error.message : LOCAL_DB_UNAVAILABLE,
  )
  process.exitCode = 1
}
