import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { TestContext } from 'node:test'

import { Client } from 'pg'
import type { PoolClient } from 'pg'

import { seedDemo } from '../../src/postgres/seed.ts'

import { temporaryDatabase } from './fixture.ts'
import { pooledClient } from './pool.ts'

const files = ['tables', 'functions', 'triggers'] as const

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

async function seed(client: Client | PoolClient): Promise<void> {
  await client.query('BEGIN')
  await client.query('CREATE SCHEMA expim')
  await client.query('SET LOCAL search_path TO expim')
  for (const file of files) {
    await client.query(read(`sql/postgres/schema/${file}.sql`))
  }
  await seedDemo(client)
  await client.query('COMMIT')
}

export async function seededSchemaClient(t: TestContext): Promise<Client> {
  const isolated = await temporaryDatabase()
  const client = new Client({ connectionString: isolated.url })
  t.after(async (): Promise<void> => {
    try {
      await client.end()
    } finally {
      await isolated.drop()
    }
  })
  await client.connect()
  await seed(client)
  return client
}

export async function seededSchemaPoolClient(t: TestContext): Promise<PoolClient> {
  const client = await pooledClient(t)
  await seed(client)
  await client.query('SET search_path TO expim')
  return client
}

export async function assertSeed(client: Client): Promise<void> {
  const result = await client.query(`SELECT
    (SELECT count(*) FROM expim.commands) AS commands,
    (SELECT count(*) FROM expim.operations) AS operations,
    (SELECT count(*) FROM expim.receipts) AS receipts,
    (SELECT count(*) FROM expim.sales) AS sales`)
  assert.deepEqual(result.rows, [{ commands: '6', operations: '6', receipts: '3', sales: '3' }])
}

export async function rejectedCommit(
  client: Client,
  item: { readonly name: string; readonly sql: string; readonly constraint: string },
): Promise<void> {
  await client.query('BEGIN')
  await client.query(item.sql)
  await assert.rejects(
    client.query('COMMIT'),
    { code: 'P0001', constraint: item.constraint },
    item.name,
  )
  await client.query('ROLLBACK')
  await assertSeed(client)
}

export async function rejectedTruncate(
  client: Client,
  item: { readonly table: 'receipts' | 'operations'; readonly constraint: string },
): Promise<void> {
  await client.query('BEGIN')
  try {
    await assert.rejects(client.query(`TRUNCATE expim.${item.table} CASCADE`), {
      code: 'P0001',
      constraint: item.constraint,
    })
  } finally {
    await client.query('ROLLBACK')
  }
  await assertSeed(client)
}
