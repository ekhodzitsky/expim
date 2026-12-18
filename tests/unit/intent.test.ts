import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseReceipt, parseSale } from '@expim/contract'
import { PATH } from '@expim/contract/constants'

import { readIntent } from '../../apps/web/src/intent.ts'
import type { Intent } from '../../apps/web/src/types.ts'

test('readIntent decodes both wire paths', () => {
  const sale = parseSale({
    date: '2026-12-08',
    productId: '1',
    quantity: '2',
    market: 'Ozon',
    unitPrice: '59990',
    commission: '10',
    logistics: '0',
    ads: '0',
  })
  const receipt = parseReceipt({
    date: '2026-12-01',
    productId: '1',
    quantity: '1',
    unitCost: '80000',
  })
  const base: Omit<Intent, 'path' | 'body'> = {
    databaseId: '00000000-0000-4000-8000-000000000001',
    key: 'key',
  }
  assert.deepEqual(readIntent({ ...base, path: PATH.sales, body: JSON.stringify(sale) }), {
    path: PATH.sales,
    input: sale,
  })
  assert.deepEqual(readIntent({ ...base, path: PATH.receipts, body: JSON.stringify(receipt) }), {
    path: PATH.receipts,
    input: receipt,
  })
})
