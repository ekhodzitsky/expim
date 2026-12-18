import type { TestContext } from 'node:test'

import { Pool } from 'pg'
import type { PoolClient } from 'pg'

import { temporaryDatabase } from './fixture.ts'

export async function pooledClient(t: TestContext): Promise<PoolClient> {
  const resources: { pool?: Pool; client?: PoolClient } = {}
  const isolated = await temporaryDatabase()
  t.after(async (): Promise<void> => {
    try {
      resources.client?.release()
      if (resources.pool) await resources.pool.end()
    } finally {
      await isolated.drop()
    }
  })
  const pool = new Pool({ connectionString: isolated.url })
  resources.pool = pool
  const client = await pool.connect()
  resources.client = client
  return client
}
