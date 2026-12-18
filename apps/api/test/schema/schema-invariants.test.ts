import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TestContext } from 'node:test'

import {
  assertSeed,
  rejectedCommit,
  rejectedTruncate,
  seededSchemaClient,
} from '../postgres/schema.ts'

const commandCases = [
  {
    name: 'ok command without operation',
    constraint: 'command_operation',
    sql: "INSERT INTO expim.commands VALUES ('x','receipt','{}','ok')",
  },
  {
    name: 'refused command with operation',
    constraint: 'command_operation',
    sql: `INSERT INTO expim.commands VALUES ('x','sale','{}','refused','2026-12-01',1);
    INSERT INTO expim.operations VALUES (7,'x','sale',1,'2026-12-01',1);
    INSERT INTO expim.sales VALUES (7,1,1000)`,
  },
  {
    name: 'operation kind differs from command kind',
    constraint: 'command_operation',
    sql: `INSERT INTO expim.commands VALUES ('x','receipt','{}','ok');
    INSERT INTO expim.operations VALUES (7,'x','sale',1,'2026-12-01',1);
    INSERT INTO expim.sales VALUES (7,1,1000)`,
  },
  {
    name: 'ok command changes to refused while operation remains',
    constraint: 'command_operation',
    sql: `UPDATE expim.commands SET outcome='refused',refusal_date='2026-12-05',shortage=1
    WHERE id='s1'`,
  },
  {
    name: 'operation reassignment strands old command',
    constraint: 'command_operation',
    sql: `INSERT INTO expim.commands VALUES ('next','receipt','{}','ok');
    UPDATE expim.operations SET command_id='next' WHERE id=1`,
  },
] as const

const detailCases = [
  {
    name: 'operation without subtype details',
    constraint: 'operation_details',
    sql: `INSERT INTO expim.commands VALUES ('x','receipt','{}','ok');
    INSERT INTO expim.operations VALUES (7,'x','receipt',1,'2026-12-01',1)`,
  },
  {
    name: 'operation with both subtype rows',
    constraint: 'operation_details',
    sql: 'INSERT INTO expim.sales VALUES (1,1,1000)',
  },
  {
    name: 'sale listing belongs to another product',
    constraint: 'operation_details',
    sql: `INSERT INTO expim.commands VALUES ('x','sale','{}','ok');
    INSERT INTO expim.operations VALUES (7,'x','sale',1,'2026-12-01',1);
    INSERT INTO expim.sales VALUES (7,3,1000)`,
  },
  {
    name: 'receipt subtype deletion',
    constraint: 'operation_details',
    sql: `DELETE FROM expim.allocations WHERE receipt_id=1;
    DELETE FROM expim.receipts WHERE operation_id=1`,
  },
  {
    name: 'sale subtype deletion',
    constraint: 'operation_details',
    sql: `DELETE FROM expim.expenses WHERE sale_id=5;
    DELETE FROM expim.allocations WHERE sale_id=5;
    DELETE FROM expim.sales WHERE operation_id=5`,
  },
  {
    name: 'operation and subtype deletion leaves ok command',
    constraint: 'command_operation',
    sql: `DELETE FROM expim.allocations WHERE receipt_id=3;
    DELETE FROM expim.receipts WHERE operation_id=3;
    DELETE FROM expim.operations WHERE id=3`,
  },
  {
    name: 'receipt reassignment strands old operation',
    constraint: 'operation_details',
    sql: `DELETE FROM expim.allocations WHERE receipt_id IN (1,2);
    DELETE FROM expim.receipts WHERE operation_id=2;
    UPDATE expim.receipts SET operation_id=2 WHERE operation_id=1`,
  },
  {
    name: 'sale reassignment strands old operation',
    constraint: 'operation_details',
    sql: `DELETE FROM expim.expenses WHERE sale_id IN (4,5);
    DELETE FROM expim.allocations WHERE sale_id IN (4,5);
    DELETE FROM expim.sales WHERE operation_id=5;
    UPDATE expim.sales SET operation_id=5 WHERE operation_id=4`,
  },
  {
    name: 'sale operation product changes without listing',
    constraint: 'operation_details',
    sql: 'UPDATE expim.operations SET product_id=2 WHERE id=4',
  },
  {
    name: 'sale listing changes to another product',
    constraint: 'operation_details',
    sql: 'UPDATE expim.sales SET listing_id=3 WHERE operation_id=4',
  },
] as const

test('schema defers command and operation consistency until commit', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  for (const item of commandCases) {
    await rejectedCommit(client, item)
  }
})

test('schema defers operation subtype consistency until commit', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  for (const item of detailCases) {
    await rejectedCommit(client, item)
  }
})

test('schema rejects ledger-breaking truncate statements', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await rejectedTruncate(client, { table: 'receipts', constraint: 'operation_details' })
  await rejectedTruncate(client, { table: 'operations', constraint: 'command_operation' })
})

test('schema commits a compensating sale deletion and refusal', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await client.query('BEGIN')
  await client.query(`DELETE FROM expim.expenses WHERE sale_id=5;
    DELETE FROM expim.allocations WHERE sale_id=5;
    DELETE FROM expim.sales WHERE operation_id=5;
    DELETE FROM expim.operations WHERE id=5;
    UPDATE expim.commands SET outcome='refused',refusal_date='2026-12-06',shortage=1
    WHERE id='s2'`)
  await client.query('COMMIT')
  const result = await client.query(`SELECT c.outcome,o.id AS operation_id
    FROM expim.commands c LEFT JOIN expim.operations o ON o.command_id=c.id WHERE c.id='s2'`)
  assert.deepEqual(result.rows, [{ outcome: 'refused', operation_id: null }])
})

test('schema permits controlled truncation to an empty ledger', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await client.query('TRUNCATE expim.commands,expim.operations,expim.receipts,expim.sales CASCADE')
  const result = await client.query(`SELECT
    (SELECT count(*) FROM expim.commands) AS commands,
    (SELECT count(*) FROM expim.operations) AS operations,
    (SELECT count(*) FROM expim.receipts) AS receipts,
    (SELECT count(*) FROM expim.sales) AS sales`)
  assert.deepEqual(result.rows, [{ commands: '0', operations: '0', receipts: '0', sales: '0' }])
})

test('schema rejects listing updates immediately', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await client.query('BEGIN')
  await assert.rejects(client.query("UPDATE expim.listings SET sku='NEW' WHERE id=1"), {
    code: 'P0001',
    message: 'immutable listing',
  })
  await client.query('ROLLBACK')
})

test('schema commits the valid six-operation seed', async (t: TestContext): Promise<void> => {
  const client = await seededSchemaClient(t)
  await assertSeed(client)
})
