import type { PoolClient } from 'pg'
import { UUID_PATTERN } from '@expim/contract/constants'

import { SQL } from './constants.ts'
import { integrityError } from './storage-error.ts'

// Every request either holds the shared identity lock or reads a stable snapshot.
export async function ledgerIdentity(client: PoolClient, lock = true): Promise<string> {
  const { rows } = await client.query<{ uuid: unknown }>(lock ? SQL.identity : SQL.identitySnapshot)
  const id = rows[0]?.uuid
  if (rows.length !== 1 || typeof id !== 'string' || !UUID_PATTERN.test(id)) integrityError()
  return id
}
