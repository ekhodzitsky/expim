import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { PoolClient } from 'pg'

import { CommandInput } from '../../src/domain/command-input.ts'
import { commandKey, sale, scenario } from '../../tools/bench/constants.ts'
import { prepare, temporary } from '../../tools/bench/dataset.ts'
import {
  backup,
  begin,
  insertCommand,
  insertLink,
  insertSale,
  latestMovement,
  openLots,
  rollback,
} from '../../tools/bench/queries.ts'
import { writeOne } from '../../tools/bench/stages.ts'
import type { Generated, Last, OpenLot } from '../../tools/bench/types.ts'

import type { ComparisonTrial, StoredAllocation, StoredOperation } from './types.ts'

const sample = { size: 5, products: 1 }

test('benchmark SQL populates the schema and resets measured writes', async (): Promise<void> => {
  await temporary(async (fixture): Promise<void> => {
    const { db, client } = fixture
    const summary = await prepare(fixture, sample)
    assert.equal(summary.links, 3)
    await client.query(backup)
    await writeOne(fixture, sample, scenario.sell)
    await writeOne(fixture, sample, scenario.buy)
    await db.verify()
    const result = await client.query<{ readonly count: string }>('SELECT count(*) FROM operations')
    assert.deepEqual(result.rows, [{ count: '5' }])
  })
})

async function comparisonTrial(client: PoolClient): Promise<ComparisonTrial> {
  await client.query(begin)
  try {
    await client.query(insertCommand, [commandKey, CommandInput.canonicalPayload(sale)])
    const inserted = await client.query<Generated>(insertSale, [
      commandKey,
      sale.date,
      1n,
      sale.unitPrice,
      sale.productId,
      sale.market,
    ])
    const generated = inserted.rows[0]
    assert.ok(generated)
    const stored = await client.query<StoredOperation>(
      `SELECT o.id,o.command_id,o.kind,s.operation_id
      FROM operations o JOIN sales s ON s.operation_id=o.id WHERE o.id=$1`,
      [generated.id],
    )
    await client.query(insertLink, [generated.id, '3', 1n])
    const linked = await client.query<StoredAllocation>(
      'SELECT sale_id,receipt_id,quantity FROM allocations WHERE sale_id=$1',
      [generated.id],
    )
    return { operations: stored.rows, allocations: linked.rows }
  } finally {
    await client.query(rollback)
  }
}

test('comparison SQL preserves operation and allocation IDs across rollback trials', async (): Promise<void> => {
  await temporary(async (fixture): Promise<void> => {
    const { client } = fixture
    await prepare(fixture, sample)
    const latest = await client.query<Last>(latestMovement, [sale.productId])
    assert.deepEqual(latest.rows, [{ latest: '2020-01-01' }])
    const lots = await client.query<OpenLot>(openLots, [sale.productId])
    assert.deepEqual(lots.rows, [{ id: '3', remaining: '1' }])
    const first = await comparisonTrial(client)
    const second = await comparisonTrial(client)
    assert.deepEqual(second, first)
    assert.deepEqual(first, {
      operations: [{ id: '6', command_id: commandKey, kind: 'sale', operation_id: '6' }],
      allocations: [{ sale_id: '6', receipt_id: '3', quantity: '1' }],
    })
  })
})
