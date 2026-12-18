import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ERROR, FIELD } from '@expim/contract/constants'

import { receipt, sale } from './ledger/support.ts'
import { fixture } from './postgres/fixture.ts'

test('an unknown product is reported on productId for receipts and sales', async (t) => {
  const db = await fixture(t)
  for (const movement of [
    { kind: 'receipt', input: { ...receipt, productId: '999' } },
    { kind: 'sale', input: { ...sale, productId: '999' } },
  ] as const) {
    const refused = await db.record(`missing-${movement.kind}`, movement)
    assert.deepEqual(refused, {
      ok: false,
      error: {
        code: ERROR.invalidField,
        field: FIELD.productId,
        message: 'Неизвестный товар.',
      },
    })
  }
})
