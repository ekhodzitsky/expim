import { strict as assert } from 'node:assert'

import type { PoolClient } from 'pg'
import { KIND, MAX_DATE } from '@expim/contract/constants'
import { parseReceipt, parseSale } from '@expim/contract'

import { ReportQueries } from '../../src/postgres/report/report-queries.ts'

import { all, sale, receipt, validationPairs, block, scenario, commandKey } from './constants.ts'
import { verify, day } from './dataset.ts'
import { begin, clearLinks, commit, restoreLinks, rollback, undo } from './queries.ts'
import type { Plan, Fixture, Sample, WriteScenario, ReadScenario } from './types.ts'

// Wall-clock helpers include their own JavaScript overhead; callers compare like with like.
export function time<T>(action: () => T) {
  const start = performance.now()
  const value = action()
  return { value, ms: performance.now() - start }
}

export async function timed<T>(action: () => Promise<T>) {
  const start = performance.now()
  const value = await action()
  return { value, ms: performance.now() - start }
}

// Restore the command and links after a measured write without resetting sequences.
async function reset(client: PoolClient) {
  await client.query(begin)
  try {
    await client.query(clearLinks)
    for (const statement of undo) await client.query(statement, [commandKey])
    await client.query(restoreLinks)
    await client.query(commit)
  } catch (error) {
    await client.query(rollback)
    throw error
  }
}

// The timer covers db.record only; report verification and rollback happen outside it.
export async function writeOne({ db, client }: Fixture, s: Sample, kind: WriteScenario) {
  const movement =
    kind === scenario.buy
      ? { kind: KIND.receipt, input: receipt }
      : { kind: KIND.sale, input: sale }
  const { ms, value } = await timed(() => db.record(commandKey, movement))
  assert(value.ok && !value.replayed)
  verify(await db.report(all), s, kind)
  await reset(client)
  return ms
}

// Validation is decoder work only, without database or HTTP overhead.
export function validation() {
  return time(() => {
    for (let i = 0; i < validationPairs; i++) {
      parseSale(sale)
      parseReceipt(receipt)
    }
  }).ms
}

function statements(client: PoolClient, end: string) {
  const queries = new ReportQueries(client)
  return [queries.catalog(), queries.arrivals(end), queries.sold(end), queries.links(end)]
}

async function sql(client: PoolClient, end: string) {
  for (const statement of statements(client, end)) await statement
}

// SQL and full report get separate timers for the same period; JSON cost is measured separately.
export async function measure({ client, db }: Fixture, s: Sample, kind: ReadScenario) {
  const date = day(s.size / block.length / s.products - 1)
  const period = kind === scenario.all ? all : { from: date, to: date }
  const queries = await timed(() => sql(client, period.to ?? MAX_DATE))
  const read = await timed(() => db.report(period))
  verify(read.value, s, kind)
  const json = time(() => JSON.stringify(read.value))
  const { totals, byProduct, byMarket } = read.value
  const compact = JSON.stringify({ totals, byProduct, byMarket })
  return {
    sql: queries.ms,
    read: read.ms,
    json: json.ms,
    bytes: Buffer.byteLength(json.value),
    summaryBytes: Buffer.byteLength(compact),
  }
}

// EXPLAIN without ANALYZE captures query plans; the statements are not executed.
export async function explain(client: PoolClient) {
  const plans = []
  for (const statement of statements(client, MAX_DATE)) {
    const { sql, params } = statement.toSQL()
    const { rows } = await client.query<Plan>(`EXPLAIN ${sql}`, params)
    plans.push(rows.map((row) => row['QUERY PLAN']).join('\n'))
  }
  return plans
}
