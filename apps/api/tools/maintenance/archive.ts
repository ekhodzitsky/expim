import { spawnSync } from 'node:child_process'
import { closeSync, openSync } from 'node:fs'

import { Client } from 'pg'

import { PostgresTls } from '../../src/postgres/postgres-tls.ts'
import { TLS_ERROR } from '../../src/postgres/postgres-tls-constants.ts'
import { PG_IMAGE } from '../../src/postgres/constants.ts'
import {
  ARCHIVE_TIMEOUT,
  ARCHIVE_TIMEOUT_CONFIG,
  ARCHIVE_TIMEOUT_MS,
  CONTAINER,
  DEFAULT_PORT,
  DESKTOP_HOST,
  DOCKER,
  DUMP,
  DUMP_ARGS,
  DUMP_ERROR,
  FORCE_KILL,
  GSS_DISABLED,
  ID_ARGS,
  ID_LINE,
  IGNORE,
  LINUX,
  LOCAL,
  LOOPBACK,
  MAX_ARCHIVE_TIMEOUT_MS,
  MS_PER_SECOND,
  PIPE,
  PROBE_TIMEOUT_MS,
  RESTORE,
  TIMEOUT_CODE,
  VERSION,
} from '../db-constants.ts'

function installed(tool: string) {
  const result = spawnSync(tool, ['--version'], {
    encoding: 'utf8',
    timeout: PROBE_TIMEOUT_MS,
    killSignal: FORCE_KILL,
  })
  return result.status === 0 && VERSION.test(result.stdout)
}

function archiveBudget() {
  const configured = process.env.EXPIM_ARCHIVE_TIMEOUT_MS
  if (configured === undefined) return ARCHIVE_TIMEOUT_MS
  const timeout = Number(configured)
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > MAX_ARCHIVE_TIMEOUT_MS) {
    throw new Error(ARCHIVE_TIMEOUT_CONFIG)
  }
  return timeout
}

function dockerArgs(container: string | undefined) {
  if (container && !CONTAINER.test(container)) throw new Error(DUMP_ERROR)
  if (container) return ['exec', '-i']
  const network = process.platform === LINUX ? ['--network', 'host'] : []
  return ['run', '--rm', '-i', ...network]
}

function route(host: string, target: string, tls: boolean) {
  if (!tls) return { PGHOST: target }
  if (target === DESKTOP_HOST && host !== target) throw new Error(TLS_ERROR.docker)
  // Use the original hostname for certificate checks even when routing inside Docker.
  return host === target ? { PGHOST: host } : { PGHOST: host, PGHOSTADDR: target }
}

function connection(url: string, container: string | undefined, local: boolean) {
  const tls = new PostgresTls(url)
  const security = tls.libpq(local)
  const client = new Client(tls.client())
  const desktop = !local && process.platform !== LINUX && LOOPBACK.has(client.host)
  const target = container ? LOCAL : desktop ? DESKTOP_HOST : client.host
  return {
    ...route(client.host, target, tls.enabled),
    PGPORT: container ? DEFAULT_PORT : String(client.port),
    PGUSER: client.user,
    PGPASSWORD: client.password,
    PGDATABASE: client.database,
    PGGSSENCMODE: GSS_DISABLED,
    ...security,
  }
}

export class Archive {
  private readonly container = process.env.EXPIM_PG_CONTAINER || undefined
  private readonly budget = archiveBudget()
  private readonly local = !this.container && installed(DUMP) && installed(RESTORE)
  private readonly connection
  private deadline?: number

  constructor(url: string) {
    this.connection = connection(url, this.container, this.local)
  }

  private run(
    tool: string,
    args: string[],
    io: [number | typeof IGNORE, number | typeof PIPE | typeof IGNORE],
  ) {
    const connection = tool === DUMP ? this.connection : {}
    const env: NodeJS.ProcessEnv = { ...process.env }
    delete env.DATABASE_URL
    for (const key of Object.keys(env)) if (key.startsWith('PG')) delete env[key]
    Object.assign(env, connection)
    const flags = Object.keys(connection).flatMap((name) => ['--env', name])
    const command = this.local ? tool : DOCKER
    const timeout = this.remaining()
    const options = this.local ? args : this.containerCommand(flags, [tool, ...args], timeout)
    const result = spawnSync(command, options, {
      env,
      stdio: [...io, IGNORE],
      encoding: 'utf8',
      timeout,
      killSignal: FORCE_KILL,
    })
    const timedOut =
      result.error !== undefined && 'code' in result.error && result.error.code === TIMEOUT_CODE
    this.remaining()
    // The timeout can round to the same millisecond as the deadline: trust the child's timeout flag.
    if (timedOut) throw new Error(ARCHIVE_TIMEOUT)
    if (result.status !== 0) throw new Error(DUMP_ERROR)
    return result.stdout
  }

  private remaining() {
    const now = performance.now()
    this.deadline ??= now + this.budget
    const timeout = Math.ceil(this.deadline - now)
    if (timeout <= 0) throw new Error(ARCHIVE_TIMEOUT)
    return timeout
  }

  private containerCommand(flags: string[], args: string[], timeout: number) {
    // Killing the Docker client does not guarantee that the command inside the container exits.
    return [
      ...dockerArgs(this.container),
      ...flags,
      this.container ?? PG_IMAGE,
      'timeout',
      '--signal=KILL',
      `${timeout / MS_PER_SECOND}s`,
      ...args,
    ]
  }

  dump(fd: number, snapshot: string) {
    this.run(DUMP, [...DUMP_ARGS, `--snapshot=${snapshot}`], [IGNORE, fd])
  }

  private restore(file: string, args: string[], output: typeof PIPE | typeof IGNORE) {
    const input = openSync(file, 'r')
    try {
      return this.run(RESTORE, args, [input, output])
    } finally {
      closeSync(input)
    }
  }

  check(file: string, id: string) {
    // Listing the table of contents alone does not read all compressed blocks.
    this.restore(file, ['--list'], IGNORE)
    this.restore(file, ['--file=-'], IGNORE)
    const sql = this.restore(file, ID_ARGS, PIPE)
    if (ID_LINE.exec(sql)?.[1] !== id) throw new Error(DUMP_ERROR)
  }
}
