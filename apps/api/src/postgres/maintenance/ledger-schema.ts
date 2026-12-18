import type { PoolClient } from 'pg'

import { SQL } from '../constants.ts'
import { seedDemo } from '../seed.ts'
import { integrityError } from '../storage-error.ts'
import type { Work, SchemaState } from '../types.ts'

import {
  ALREADY_INITIALIZED,
  CHECK_IDENTITY,
  DDL,
  INSPECT,
  RESET_SEQUENCES,
  SHA256,
  SIGNATURE,
  UNSUPPORTED,
  VERSION,
} from './ledger-schema-constants.ts'

// Schema changes, initial data and their verification share the caller's transaction.
export class LedgerSchema {
  private readonly client: PoolClient

  constructor(client: PoolClient) {
    this.client = client
  }

  private async marker() {
    const { rows } = await this.client.query<{ digest: unknown }>(SIGNATURE)
    const digest = rows[0]?.digest
    if (typeof digest !== 'string' || !SHA256.test(digest)) throw new Error(UNSUPPORTED)
    return `${VERSION} ${digest}`
  }

  private async inspect() {
    const { rows } = await this.client.query<SchemaState>(INSPECT)
    if (!rows[0]) throw new Error(UNSUPPORTED)
    return rows[0]
  }

  async open(load?: Work<void>) {
    // Concurrent first starts must decide who seeds the catalog before issuing DDL.
    await this.client.query(SQL.bootstrap)
    await this.client.query(SQL.schema)
    const state = await this.inspect()
    if (!state.empty || state.marker !== null) {
      if (load) throw new Error(ALREADY_INITIALIZED)
      await this.validate(state)
      return
    }
    await this.client.query(DDL)
    if (load) await load(this.client)
    else await seedDemo(this.client)
    await LedgerSchema.resetSequences(this.client)
    await this.client.query(`COMMENT ON SCHEMA expim IS '${await this.marker()}'`)
  }

  private async validate({ marker }: SchemaState, expectedId?: string) {
    if (typeof marker !== 'string' || marker !== (await this.marker())) throw new Error(UNSUPPORTED)
    const { rows } = await this.client.query<{ uuid: string }>(CHECK_IDENTITY)
    if (rows.length !== 1) throw new Error(UNSUPPORTED)
    if (expectedId !== undefined && rows[0]?.uuid !== expectedId) integrityError()
  }

  // Maintenance must never initialize an empty database or switch to another ledger.
  async verify(expectedId?: string) {
    await this.validate(await this.inspect(), expectedId)
  }

  static async resetSequences(client: Pick<PoolClient, 'query'>): Promise<void> {
    await client.query(RESET_SEQUENCES)
  }
}
