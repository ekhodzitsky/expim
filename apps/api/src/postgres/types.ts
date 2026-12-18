import type { PoolClient } from 'pg'
import type { ERROR, FEE_KINDS } from '@expim/contract/constants'

import type { OUTCOME } from './constants.ts'

export type ExpenseKind = (typeof FEE_KINDS)[number]

export type Outcome = (typeof OUTCOME)[keyof typeof OUTCOME]

export type StorageCode = typeof ERROR.busy | typeof ERROR.integrity

// The callback runs inside the transaction; it must not begin, commit, or release it.
export type Work<T> = (client: PoolClient) => Promise<T>

export type SchemaState = {
  readonly marker: unknown
  readonly empty: boolean
}

// The token is usable only while the exporting transaction is open.
export type BackupSnapshot = {
  readonly id: string
  readonly token: string
}

export type SaveBackup = (snapshot: BackupSnapshot) => Promise<void>

export type PublishedBackup = {
  readonly snapshot: BackupSnapshot
  readonly path: string
}

export type PublishBackup = (snapshot: BackupSnapshot) => Promise<PublishedBackup>

export type StoredRefusal = {
  readonly kind: string
  readonly payload: string
  readonly day: string | null
  readonly shortage: string | bigint | null
}
