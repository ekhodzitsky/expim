// Isolated experiment. Both paths use the same validated synthetic sale and transaction.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'

import type { PoolClient } from 'pg'
import { KIND } from '@expim/contract/constants'
import { parseReport, parseSale, type Report } from '@expim/contract'

import { AllocationStore } from '../src/postgres/write/allocation-store.ts'
import { ReportReader } from '../src/postgres/report/report-reader.ts'
import { CommandInput } from '../src/domain/command-input.ts'

import {
  seed,
  digestEncoding,
  comparisonScope,
  tiedKey,
  sale as movement,
  all,
  hashAlgorithm,
  scenario,
  comparisonPairs,
  orderCycle,
  jsonIndent,
  tiedReceipt,
  shortageQuantity,
  remainingQuantity,
  tiedSaleCost,
  remainingCost,
  commandKey,
} from './bench/constants.ts'
import { prepare, readSample, verify, temporary } from './bench/dataset.ts'
import * as sql from './bench/queries.ts'
import { time, timed } from './bench/stages.ts'
import type { Fixture, OpenLot, Last, Generated } from './bench/types.ts'

const sample = readSample()

async function append(client: PoolClient, id: string, qty: bigint) {
  let needed = qty
  const { rows } = await client.query<OpenLot>(sql.openLots, [movement.productId])
  for (const lot of rows) {
    const remaining = BigInt(lot.remaining)
    const used = remaining < needed ? remaining : needed
    await client.query(sql.insertLink, [id, lot.id, used])
    needed -= used
    if (!needed) break
  }
  assert.equal(needed, 0n, 'shortage')
}

async function insert(client: PoolClient, incremental: boolean, qty: bigint) {
  const product = movement.productId
  await client.query(sql.lockProduct, [product])
  if (incremental) {
    const { rows } = await client.query<Last>(sql.latestMovement, [product])
    const latest = rows[0]?.latest
    assert(latest && movement.date > latest)
  }
  const input = parseSale({ ...movement, quantity: String(qty) })
  await client.query(sql.insertCommand, [commandKey, CommandInput.canonicalPayload(input)])
  const { rows } = await client.query<Generated>(sql.insertSale, [
    commandKey,
    movement.date,
    qty,
    movement.unitPrice,
    product,
    movement.market,
  ])
  const inserted = rows[0]
  assert(inserted)
  if (incremental) await append(client, inserted.id, qty)
  else assert.equal(await new AllocationStore(client).refresh(BigInt(product)), null)
}

// Roll back every run, including failed experiments. The harness assigns an explicit
// operation ID so each comparison pair reads identical reports.
async function trial(client: PoolClient, incremental: boolean, qty = 1n) {
  await client.query(sql.begin)
  try {
    const { ms } = await timed(() => insert(client, incremental, qty))
    const report = await new ReportReader(client).read(all)
    return { saleMs: ms, report }
  } finally {
    await client.query(sql.rollback)
  }
}

async function edgeCases({ db, client }: Fixture) {
  await db.initialize()
  const before = await db.report(all)
  await assert.rejects(trial(client, true, shortageQuantity), /shortage/)
  assert.deepEqual(await db.report(all), before)
  assert((await db.record(tiedKey, { kind: KIND.receipt, input: tiedReceipt })).ok)
  const sale = (await db.report(all)).sales.find((s) => s.date === tiedReceipt.date)
  assert.equal(sale?.cost, tiedSaleCost)
  const updated = await trial(client, true, remainingQuantity)
  assert.equal(updated.report.sales.at(-1)?.cost, remainingCost)
  assert.deepEqual((await trial(client, false, remainingQuantity)).report, updated.report)
}

function project({
  databaseId,
  period,
  asOf,
  products,
  totals,
  byProduct,
  byMarket,
  stockValue,
}: Report) {
  return { databaseId, period, asOf, products, totals, byProduct, byMarket, stockValue }
}

function serialization(report: Report) {
  const summary = project(report)
  const full = time(() => JSON.stringify(report))
  const compact = time(() => JSON.stringify(summary))
  assert.deepEqual(JSON.parse(compact.value), project(parseReport(JSON.parse(full.value))))
  return {
    fullMs: full.ms,
    compactMs: compact.ms,
    fullBytes: Buffer.byteLength(full.value),
    compactBytes: Buffer.byteLength(compact.value),
    digest: createHash(hashAlgorithm).update(full.value).digest(digestEncoding),
  }
}

async function measure(client: PoolClient, incremental: boolean) {
  const { saleMs, report } = await trial(client, incremental)
  verify(report, sample, scenario.sell)
  return { saleMs, ...serialization(report) }
}

async function pair(client: PoolClient, i: number) {
  const appendFirst = i % orderCycle === 1
  const a = await measure(client, appendFirst)
  const b = await measure(client, !appendFirst)
  assert.equal(a.digest, b.digest, 'Reports including FIFO pairs must match')
  const [full, append] = appendFirst ? [b, a] : [a, b]
  return { full, append }
}

async function run(fixture: Fixture) {
  const setup = await prepare(fixture, sample)
  const warm = await pair(fixture.client, 0)
  const measurements = []
  for (let i = 1; i <= comparisonPairs; i++) measurements.push(await pair(fixture.client, i))
  return {
    seed,
    node: process.version,
    cpu: cpus()[0]?.model,
    comparisonScope,
    sample,
    setup,
    warm,
    measurements,
  }
}

await temporary(edgeCases)
console.log(JSON.stringify(await temporary(run), null, jsonIndent))
