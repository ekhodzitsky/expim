import { Pool, type PoolClient } from 'pg'
import { ERROR } from '@expim/contract/constants'

import {
  CONNECTION_TIMEOUT_MS,
  HTTP_CONNECTION_DEADLINE_MS,
  MESSAGE,
  PG_MAJOR,
  SQL,
  VERSION_SCALE,
} from './constants.ts'
import { isContention, StorageError } from './storage-error.ts'
import { PostgresTls } from './postgres-tls.ts'
import type { Work } from './types.ts'

export class Transactions {
  private readonly pool: Pool
  private readonly checked = new WeakSet<PoolClient>()
  constructor(url: string) {
    if (!url) throw new Error(MESSAGE.connection)
    this.pool = new Pool({
      ...new PostgresTls(url).client(),
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    })
    this.pool.on('error', () => console.error(MESSAGE.unavailable))
  }

  async close() {
    await this.pool.end()
  }

  // Snapshots are repeatable-read and read-only; writes use READ COMMITTED and a SQL deadline.
  snapshot<T>(read: Work<T>) {
    return this.transaction(SQL.snapshot, read)
  }
  write<T>(write: Work<T>) {
    return this.transaction(SQL.begin, write)
  }
  requestSnapshot<T>(read: Work<T>) {
    return this.transaction(SQL.snapshot, read, true)
  }
  requestWrite<T>(write: Work<T>) {
    return this.transaction(SQL.begin, write, true)
  }

  // Validate each new physical connection once; a replaced pool connection cannot inherit the check.
  private async checkVersion(client: PoolClient) {
    // Pool clients keep their physical connection. Replacements must be checked independently.
    if (this.checked.has(client)) return
    const version = await client.query<{ server_version_num: string }>(SQL.version)
    if (Math.floor(Number(version.rows[0]?.server_version_num) / VERSION_SCALE) !== PG_MAJOR) {
      throw new Error(MESSAGE.version)
    }
    this.checked.add(client)
  }

  private requestDeadline(client: PoolClient, fail: (error: Error) => void, request: boolean) {
    if (!request) return undefined
    return setTimeout(() => {
      fail(new StorageError(ERROR.busy))
      // A lost network response can outlive PostgreSQL's own transaction timer.
      void client.end().catch(fail)
    }, HTTP_CONNECTION_DEADLINE_MS)
  }

  private async begin(client: PoolClient, sql: string, request: boolean) {
    await this.checkVersion(client)
    if (request) await client.query(SQL.requestSetup)
    await client.query(sql)
  }

  private async commit(client: PoolClient) {
    // COMMIT in an aborted transaction succeeds at the protocol level with a ROLLBACK tag.
    const result = await client.query(SQL.commit)
    if (result.command !== SQL.commit) throw new Error(MESSAGE.commit)
  }

  private normalize(error: unknown, failure: Error | undefined): unknown {
    const cause = failure ?? error
    return isContention(error) || isContention(cause) ? new StorageError(ERROR.busy) : cause
  }

  // Hold one physical connection through COMMIT. Never leak session settings between requests.
  private async transaction<T>(begin: string, work: Work<T>, request = false): Promise<T> {
    const client = await this.pool.connect()
    let active = false
    let failure: Error | undefined
    // pg-pool listens only while a connection is idle. A disconnect can also arrive
    // between queries, for example while a backup is running on another connection.
    const disconnected = (error: Error) => (failure ??= error)
    const resetRequest = async () => {
      if (request && !failure) await client.query(SQL.requestReset).catch(disconnected)
    }
    client.on('error', disconnected)
    const deadline = this.requestDeadline(client, disconnected, request)
    try {
      await this.begin(client, begin, request)
      active = true
      await client.query(SQL.settings)
      if (request) await client.query(SQL.requestSettings)
      const result = await work(client)
      if (failure) throw failure
      await this.commit(client)
      return result
    } catch (error) {
      if (active && !failure) await client.query(SQL.rollback).catch(disconnected)
      throw this.normalize(error, failure)
    } finally {
      await resetRequest()
      clearTimeout(deadline)
      client.off('error', disconnected)
      client.release(Boolean(failure))
    }
  }
}
