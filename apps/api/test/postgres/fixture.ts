import { randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'

import { Client, escapeIdentifier } from 'pg'

import { TEST_PREFIX, REQUIRED } from './constants.ts'

// Generate the database name here so teardown can never drop a user-supplied database.
export async function temporaryDatabase() {
  const connectionString = process.env.TEST_DATABASE_URL
  if (!connectionString) throw new Error(REQUIRED)
  const name = `${TEST_PREFIX}${randomUUID().replaceAll('-', '')}`
  const target = new URL(connectionString)
  target.pathname = name
  async function change(sql: string) {
    const client = new Client({ connectionString })
    await client.connect()
    try {
      await client.query(sql)
    } finally {
      await client.end()
    }
  }
  await change(`CREATE DATABASE ${escapeIdentifier(name)} TEMPLATE template0`)
  return {
    url: target.href,
    drop: () => change(`DROP DATABASE IF EXISTS ${escapeIdentifier(name)} WITH (FORCE)`),
  }
}
export async function fixture(t: TestContext) {
  const { Database } = await import('../../src/postgres/database.ts')
  const temp = await temporaryDatabase()
  const db = new Database(temp.url)
  t.after(async () => {
    await db.close()
    await temp.drop()
  })
  await db.initialize()
  return db
}
