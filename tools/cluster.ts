import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

import { Client } from 'pg'

import { PG_IMAGE } from '../apps/api/src/postgres/constants.ts'

import {
  ACTION,
  BAD_ACTION,
  BENCH,
  COMPARE,
  COVERAGE,
  CONTAINER_PORT,
  DOCKER,
  ENCODING,
  HEAP,
  LOCAL_URL,
  MAP_PORT,
  NODE_TEST,
  PLAYWRIGHT,
  POLL_INTERVAL,
  READY_TIMEOUT,
  SECRET_BYTES,
  STARTUP_FAILED,
} from './constants.ts'

// Disposable PostgreSQL container; each scenario gets its own database and fresh credentials.
function scenario(action: string | undefined) {
  if (!action) throw new Error(BAD_ACTION)
  switch (action) {
    case ACTION.test:
      return NODE_TEST
    case ACTION.coverage:
      return COVERAGE
    case ACTION.e2e:
      return PLAYWRIGHT
    case ACTION.bench:
      return [HEAP, BENCH]
    case ACTION.compare:
      return [HEAP, COMPARE]
    default:
      throw new Error(BAD_ACTION)
  }
}

class TestCluster {
  private readonly password = randomBytes(SECRET_BYTES).toString('hex')
  private readonly id = execFileSync(
    DOCKER,
    ['run', '--rm', '-d', '-p', MAP_PORT, '-e', 'POSTGRES_PASSWORD', PG_IMAGE],
    {
      encoding: ENCODING,
      env: { ...process.env, POSTGRES_PASSWORD: this.password },
    },
  ).trim()

  private async ready() {
    const mapping = execFileSync(DOCKER, ['port', this.id, CONTAINER_PORT], { encoding: ENCODING })
    const port = Number(mapping.trim().split(':').at(-1))
    const url = `postgresql://postgres:${this.password}@${LOCAL_URL}:${port}/postgres`
    // The container can accept TCP before initdb has finished. Probe the actual database.
    const deadline = Date.now() + READY_TIMEOUT
    for (; Date.now() < deadline;) {
      const db = new Client({ connectionString: url, connectionTimeoutMillis: POLL_INTERVAL })
      try {
        await db.connect()
        return url
      } catch {
        await delay(POLL_INTERVAL)
      } finally {
        await db.end()
      }
    }
    throw new Error(STARTUP_FAILED)
  }

  async run(args: string[]) {
    const url = await this.ready()
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      TEST_DATABASE_URL: url,
      TEST_PG_CONTAINER: this.id,
    }
    delete env.DATABASE_URL
    const result = spawnSync(process.execPath, args, { env, stdio: 'inherit' })
    if (result.error) throw result.error
    process.exitCode = result.status ?? 1
  }

  [Symbol.dispose]() {
    execFileSync(DOCKER, ['rm', '-f', this.id], { stdio: 'ignore' })
  }
}

const [, , action, ...extra] = process.argv
const args = scenario(action)
using cluster = new TestCluster()
await cluster.run([...args, ...extra])
