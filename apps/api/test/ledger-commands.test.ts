import { test } from 'node:test'
import assert from 'node:assert/strict'

import { fixture } from './postgres/fixture.ts'
import {
  all,
  connect,
  pairs,
  publishFixtureBackup,
  sale,
  receipt,
  session,
} from './ledger/support.ts'

const conflict = {
  ok: false,
  error: { code: 'key_conflict', message: 'Ключ уже использован для другой операции.' },
}
const arrival = { kind: 'receipt', input: receipt } as const
const order = { kind: 'sale', input: sale } as const
const deficit = { kind: 'sale', input: { ...sale, quantity: '2', date: '2026-12-04' } } as const

test('backdated receipt reallocates only the affected product, repeat survives restart', async (t) => {
  const db = await fixture(t)
  const result = await db.record('arrival', arrival)
  assert.ok(result.ok && !result.replayed)
  await using sql = await connect(db.url)
  assert.deepEqual(await pairs(sql.client), [
    ['4', '1', '1'],
    ['4', '7', '1'],
    ['5', '2', '1'],
    ['6', '3', '2'],
  ])
  await using next = session(db.url)
  await next.db.initialize()
  const replay = await next.db.record('arrival', arrival)
  assert.deepEqual(replay, { ...result, replayed: true })
  assert.deepEqual(await next.db.record('arrival', order), conflict)
  assert.equal((await next.db.report(all)).receipts.length, 4)
})

test('kopeck sale persists once with one nonzero expense', async (t) => {
  const db = await fixture(t)
  const input = { ...sale, productId: '2' }
  const result = await db.record('order', { kind: 'sale', input })
  assert.ok(result.ok && !result.replayed)
  await using next = session(db.url)
  await next.db.initialize()
  const { ads, ...other } = input
  const replay = await next.db.record('order', { kind: 'sale', input: { ads, ...other } })
  assert.deepEqual(replay, { ...result, replayed: true })
  await using sql = await connect(db.url)
  assert.deepEqual(await pairs(sql.client), [
    ['4', '1', '1'],
    ['4', '2', '1'],
    ['5', '2', '1'],
    ['6', '3', '2'],
    ['7', '3', '1'],
  ])
  const rows = await sql.client.query(
    'SELECT unit_price,amount FROM sales JOIN expenses ON operation_id=sale_id WHERE operation_id=7',
  )
  assert.deepEqual(rows.rows, [{ unit_price: '59990', amount: '10' }])
  assert.deepEqual(
    await db.record('order', { kind: 'sale', input: { ...input, ads: '1' } }),
    conflict,
  )
})

for (const sameDay of [false, true]) {
  test(`first failing sale stays refused after restock, extra same-day sale: ${sameDay}`, async (t) => {
    const db = await fixture(t)
    if (sameDay) {
      assert.ok(
        (await db.record('day', { kind: 'sale', input: { ...sale, date: '2026-12-06' } })).ok,
      )
    }
    const original = await db.report(all)
    const refused = await db.record('deficit', deficit)
    assert.deepEqual(refused, {
      ok: false,
      error: {
        code: 'insufficient_stock',
        date: '2026-12-06',
        shortage: '1',
        message: 'Недостаточно товара на 06.12.2026. Не хватает 1 шт.',
      },
    })
    assert.deepEqual(await db.report(all), original)
    const input = { ...receipt, quantity: sameDay ? '2' : '1' }
    assert.ok((await db.record('new', { kind: 'receipt', input })).ok)
    await using next = session(db.url)
    await next.db.initialize()
    assert.deepEqual(await next.db.record('deficit', deficit), refused)
    const saved = await next.db.record('different', deficit)
    assert.ok(saved.ok && !saved.replayed)
  })
}

test('failed allocation and missing listing leave all original data and key intact', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  const original = await db.report(all)
  await sql.client.query(`CREATE FUNCTION abort_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'stop'; END $$;
    CREATE TRIGGER stop BEFORE INSERT ON allocations FOR EACH ROW EXECUTE FUNCTION abort_insert()`)
  await assert.rejects(db.record('order', order))
  await sql.client.query('DROP TRIGGER stop ON allocations; DROP FUNCTION abort_insert()')
  assert.deepEqual(await db.report(all), original)
  const rejected = await db.record('order', {
    kind: 'sale',
    input: { ...sale, market: 'WB', productId: '2' },
  })
  assert.ok(!rejected.ok && rejected.error.code === 'unknown_listing')
  assert.equal((await sql.client.query("SELECT id FROM commands WHERE id='order'")).rowCount, 0)
  const saved = await db.record('order', order)
  assert.ok(saved.ok && !saved.replayed)
  assert.equal(saved.result.id, '8')
  await db.verify()
})

test('untyped callers cannot persist noncanonical or negative inputs', async (t) => {
  const db = await fixture(t)
  const before = await db.report(all)
  const purchase = await db.record('bad-quantity', {
    kind: 'receipt',
    input: { ...receipt, quantity: '01' },
  })
  const invalidSale = await db.record('bad-expense', {
    kind: 'sale',
    input: { ...sale, ads: '-1' },
  })
  assert.ok(!purchase.ok && purchase.error.code === 'invalid_field')
  assert.ok(!invalidSale.ok && invalidSale.error.code === 'invalid_field')
  assert.deepEqual(await db.report(all), before)
  assert.ok((await db.record('bad-quantity', arrival)).ok)
  assert.ok((await db.record('bad-expense', order)).ok)
})

test('unrecognized movement kinds cannot consume a command key', async (t) => {
  const db = await fixture(t)
  // @ts-expect-error Simulate a caller that cannot enforce the TypeScript discriminant.
  const result = await db.record('unknown', { kind: 'unknown', input: receipt })
  assert.ok(!result.ok && result.error.code === 'invalid_request')
  assert.ok((await db.record('unknown', arrival)).ok)
})

test('new sales and backdated receipts preserve unchanged FIFO links', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  // Any rewrite of an unaffected sale fails, even if the resulting quantities happen to match.
  await sql.client.query(`CREATE FUNCTION protect_link() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'unchanged sale rewritten'; END $$;
    CREATE TRIGGER protect_link BEFORE UPDATE OR DELETE ON allocations
    FOR EACH ROW WHEN (OLD.sale_id = 5) EXECUTE FUNCTION protect_link()`)
  const result = await db.record('sell', order)
  assert.ok(result.ok)
  assert.ok((await db.record('arrival', arrival)).ok)
  await sql.client.query('DROP TRIGGER protect_link ON allocations; DROP FUNCTION protect_link()')
  await db.verify()
  assert.equal((await db.report(all)).sales[0]?.cost, '170000')
})

test('chronological sales cross lots and match a full FIFO rebuild', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  const purchased = { ...receipt, date: '2026-12-09', quantity: '2' }
  assert.ok((await db.record('new-lot', { kind: 'receipt', input: purchased })).ok)
  const split = { ...sale, date: '2026-12-10', quantity: '2' }
  assert.ok((await db.record('split', { kind: 'sale', input: split })).ok)
  const last = { ...sale, date: '2026-12-11' }
  assert.ok((await db.record('last-unit', { kind: 'sale', input: last })).ok)
  const before = await pairs(sql.client)
  assert.deepEqual(before.slice(-3), [
    ['8', '2', '1'],
    ['8', '7', '1'],
    ['9', '7', '1'],
  ])
  const shortage = { ...sale, date: '2026-12-12' }
  const denied = await db.record('no-stock', { kind: 'sale', input: shortage })
  assert.ok(!denied.ok && denied.error.code === 'insufficient_stock')
  assert.equal(denied.error.date, shortage.date)
  assert.equal(denied.error.shortage, '1')
  assert.deepEqual(await pairs(sql.client), before)
  await db.rebuild(publishFixtureBackup)
  assert.deepEqual(await pairs(sql.client), before)
})

test('a missing split in the preceding sale falls back to full FIFO replay', async (t) => {
  const db = await fixture(t)
  await using sql = await connect(db.url)
  await sql.client.query('DELETE FROM allocations WHERE sale_id=5')
  assert.ok((await db.record('repair-and-sell', order)).ok)
  await db.verify()
  assert.deepEqual((await pairs(sql.client)).slice(-3), [
    ['5', '2', '1'],
    ['6', '3', '2'],
    ['7', '2', '1'],
  ])
})
