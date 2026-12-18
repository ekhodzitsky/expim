import { strict as assert } from 'node:assert'

import { Pool, type PoolClient } from 'pg'
import { KIND, MARKET, MAX_DATE, ZERO } from '@expim/contract/constants'
import { parseSale, parseReceipt } from '@expim/contract'
import type { Report } from '@expim/contract'

import { temporaryDatabase } from '../../test/postgres/fixture.ts'
import { Database } from '../../src/postgres/database.ts'
import { AllocationStore } from '../../src/postgres/write/allocation-store.ts'
import { CommandInput } from '../../src/domain/command-input.ts'

import {
  seed,
  batchSize,
  block,
  firstYear,
  sampleSizes,
  productCounts,
  scenario,
  commission,
  unitsSoldPerBlock,
  unitCost,
  unitPrice,
} from './constants.ts'
import { addCatalog, batch, configure, info } from './queries.ts'
import type { Fixture, Summary, Sample, Step, WriteScenario, ReadScenario } from './types.ts'

export function readSample(): Sample {
  const [size, products] = process.argv.filter((arg, index) => index > 1 && !arg.startsWith('--'))
  const sample = { size: Number(size), products: Number(products) }
  assert(sampleSizes.includes(sample.size))
  assert(productCounts.includes(sample.products))
  return sample
}

export function day(offset: number) {
  return new Date(Date.UTC(firstYear, 0, 1 + offset)).toISOString().slice(0, MAX_DATE.length)
}

function payload(date: string, product: number, step: Step) {
  const movement = { date, productId: String(product), quantity: String(step.quantity) }
  const data =
    step.kind === KIND.receipt
      ? parseReceipt({ ...movement, unitCost: String(step.price) })
      : parseSale({
          ...movement,
          unitPrice: String(step.price),
          market: MARKET.ozon,
          ads: ZERO,
          logistics: ZERO,
          commission: String(step.commission),
        })
  return CommandInput.canonicalPayload(data)
}

function row(i: number, s: Sample) {
  const blockIndex = Math.floor(i / block.length)
  const date = day(Math.floor(blockIndex / s.products))
  const product = 1 + ((blockIndex + seed) % s.products)
  const step = block[i % block.length]
  assert(step)
  const id = i + 1
  return {
    id,
    key: `bench-${id}`,
    kind: step.kind,
    payload: payload(date, product, step),
    product,
    day: date,
    qty: step.quantity,
    price: String(step.price),
    fee: step.kind === KIND.sale ? String(step.commission) : ZERO,
  }
}

async function populate(client: PoolClient, s: Sample) {
  await client.query(addCatalog, [s.products, MARKET.ozon])
  for (let i = 0; i < s.size; i += batchSize) {
    const rows = Array.from({ length: Math.min(batchSize, s.size - i) }, (_, n) => row(i + n, s))
    await client.query(batch, [JSON.stringify(rows)])
  }
  await new AllocationStore(client).rebuild()
}

export async function prepare({ db, client }: Fixture, s: Sample) {
  assert.equal(s.size % (block.length * s.products), 0)
  await db.import((connection) => populate(connection, s))
  const [summary] = (await client.query<Summary>(info)).rows
  assert(summary)
  return summary
}

export async function temporary<T>(action: (fixture: Fixture) => Promise<T>) {
  const { url, drop } = await temporaryDatabase()
  await using fixture = { url, [Symbol.asyncDispose]: drop }
  const db = new Database(fixture.url)
  const pool = new Pool({ connectionString: url })
  try {
    const client = await pool.connect()
    try {
      await client.query(configure)
      return await action({ db, client })
    } finally {
      client.release()
    }
  } finally {
    await Promise.all([db.close(), pool.end()])
  }
}

export function verify(r: Report, s: Sample, kind: ReadScenario | WriteScenario) {
  const count = BigInt(s.size / block.length)
  const selected = kind === scenario.last ? BigInt(s.products) : count
  const stock = count + (kind === scenario.buy ? 1n : 0n) - (kind === scenario.sell ? 1n : 0n)
  const units = selected * unitsSoldPerBlock + (kind === scenario.sell ? 1n : 0n)
  assert.equal(BigInt(r.totals.revenue), units * unitPrice)
  assert.equal(BigInt(r.totals.expenses), selected * commission)
  assert.equal(BigInt(r.totals.cost), units * unitCost)
  assert.equal(BigInt(r.totals.profit), units * (unitPrice - unitCost) - selected * commission)
  assert.equal(BigInt(r.stockValue), stock * unitCost)
  assert.equal(
    r.stock.reduce((sum, row) => sum + BigInt(row.quantity), 0n),
    stock,
  )
}
