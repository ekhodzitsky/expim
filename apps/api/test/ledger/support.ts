import { Client } from 'pg'
import { parseSale, parseReceipt } from '@expim/contract'

import { Database } from '../../src/postgres/database.ts'
import type { PublishBackup } from '../../src/postgres/types.ts'

// Exercise the storage protocol independently from the filesystem adapter tested by db-cli.
export const publishFixtureBackup: PublishBackup = async (snapshot) => ({
  snapshot,
  path: 'fixture.dump',
})

export const all = { from: null, to: null } as const
export const sale = parseSale({
  market: 'Ozon',
  productId: '1',
  date: '2026-12-08',
  quantity: '1',
  unitPrice: '59990',
  commission: '10',
  logistics: '0',
  ads: '0',
})
export const receipt = parseReceipt({
  productId: '1',
  date: '2026-12-02',
  quantity: '1',
  unitCost: '90000',
})

export async function connect(url: string) {
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    await client.query('SET search_path TO expim')
    return { client, [Symbol.asyncDispose]: () => client.end() }
  } catch (error) {
    await client.end()
    throw error
  }
}

export function session(url: string) {
  const db = new Database(url)
  return { db, [Symbol.asyncDispose]: () => db.close() }
}

export async function pairs(client: Client) {
  const result = await client.query<string[]>({
    text: 'SELECT sale_id,receipt_id,quantity FROM allocations ORDER BY sale_id,receipt_id',
    rowMode: 'array',
  })
  return result.rows
}
