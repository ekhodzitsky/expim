import { drizzle } from 'drizzle-orm/node-postgres'
import type { Client, PoolClient } from 'pg'

import {
  allocations,
  commands,
  expenses,
  listings,
  operations,
  products,
  receipts,
  sales,
} from './schema.ts'
import {
  SEED_ALLOCATIONS,
  SEED_COMMANDS,
  SEED_EXPENSES,
  SEED_LISTINGS,
  SEED_OPERATIONS,
  SEED_PRODUCTS,
  SEED_RECEIPTS,
  SEED_SALES,
} from './seed-constants.ts'

export async function seedDemo(client: Client | PoolClient): Promise<void> {
  const db = drizzle(client)
  await db.insert(products).values([...SEED_PRODUCTS])
  await db.insert(listings).values([...SEED_LISTINGS])
  await db.insert(commands).values([...SEED_COMMANDS])
  await db.insert(operations).values([...SEED_OPERATIONS])
  await db.insert(receipts).values([...SEED_RECEIPTS])
  await db.insert(sales).values([...SEED_SALES])
  await db.insert(expenses).values([...SEED_EXPENSES])
  await db.insert(allocations).values([...SEED_ALLOCATIONS])
}
