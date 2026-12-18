import type { PoolClient } from 'pg'

import { SQL } from '../constants.ts'
import { integrityError } from '../storage-error.ts'
import type { PublishBackup, SaveBackup } from '../types.ts'
import { AllocationStore } from '../write/allocation-store.ts'

import { PrimaryLedgerCheck } from './primary-ledger-check.ts'
import { LedgerSchema } from './ledger-schema.ts'
import { CHECK_IDENTITY, LOCK_IDENTITY, ROTATE_IDENTITY } from './ledger-schema-constants.ts'

export class LedgerMaintenance {
  private readonly client: PoolClient
  private readonly allocations: AllocationStore
  private readonly primary: PrimaryLedgerCheck
  private readonly schema: LedgerSchema

  constructor(client: PoolClient) {
    this.client = client
    this.allocations = new AllocationStore(client)
    this.primary = new PrimaryLedgerCheck(client)
    this.schema = new LedgerSchema(client)
  }

  async verifyData() {
    await this.primary.verify()
    await this.allocations.verify()
  }

  async verify(id?: string) {
    await this.schema.verify(id)
    await this.verifyData()
  }

  async activateRestored(expectedId: string): Promise<string> {
    // Writers pin the UUID before acquiring product locks. Wait in the same order.
    await this.client.query(LOCK_IDENTITY)
    await this.client.query(SQL.maintenance)
    await this.verify(expectedId)
    // Keep the command journal intact. Only the identity accepted by old clients changes.
    const { rows } = await this.client.query<{ uuid: string }>(ROTATE_IDENTITY, [expectedId])
    const id = rows[0]?.uuid
    if (rows.length !== 1 || !id || id === expectedId) integrityError()
    return id
  }

  async backup(save: SaveBackup, id?: string) {
    await this.client.query(SQL.maintenance)
    await this.verify(id)
    await save(await this.snapshot())
  }

  async rebuild(publish: PublishBackup, id?: string) {
    await this.client.query(SQL.maintenance)
    await this.schema.verify(id)
    await this.primary.verify()
    const snapshot = await this.snapshot()
    const backup = await publish(snapshot)
    if (
      typeof backup?.path !== 'string' ||
      !backup.path ||
      backup.snapshot?.id !== snapshot.id ||
      backup.snapshot.token !== snapshot.token
    ) {
      integrityError()
    }
    // Rebuild verifies the replacement while the maintenance locks are still held.
    await this.allocations.rebuild()
  }

  private async snapshot() {
    const { rows: identities } = await this.client.query<{ uuid: string }>(CHECK_IDENTITY)
    const { rows } = await this.client.query<{ snapshot: string }>(SQL.exportSnapshot)
    const id = identities[0]?.uuid
    const token = rows[0]?.snapshot
    if (!id || !token) integrityError()
    // The exporting transaction stays open until pg_dump finishes. Maintenance locks
    // also keep writes and their sequence advances out of the verified interval.
    return Object.freeze({ id, token })
  }
}
