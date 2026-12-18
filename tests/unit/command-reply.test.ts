import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseResult, parseSale, type ApiError } from '@expim/contract'
import { ERROR, KIND, PATH, STATUS } from '@expim/contract/constants'

import { classifyCommandReply } from '../../apps/web/src/command-reply.ts'
import { SUBMISSION } from '../../apps/web/src/constants.ts'
import type { Intent } from '../../apps/web/src/types.ts'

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
const saleIntent: Intent = {
  databaseId: '00000000-0000-4000-8000-000000000001',
  key: 'key',
  body: JSON.stringify(sale),
  path: PATH.sales,
}
const receiptIntent: Intent = { ...saleIntent, path: PATH.receipts }

function error(code: string, fields: Partial<ApiError> = {}): ApiError {
  return { code, message: 'Описание отказа', ...fields }
}

function rejected(intent: Intent, failure: ApiError) {
  return { kind: SUBMISSION.rejected, intent, error: failure }
}

test('a 2xx result is accepted only for its command kind', () => {
  const result = parseResult({ kind: KIND.sale, id: '7' })
  const saved = { kind: SUBMISSION.saved, result }
  assert.deepEqual(classifyCommandReply(STATUS.created, result, saleIntent), saved)
  assert.deepEqual(classifyCommandReply(STATUS.ok, result, saleIntent), saved)
  const receipt = parseResult({ kind: KIND.receipt, id: '7' })
  assert.deepEqual(classifyCommandReply(STATUS.created, receipt, saleIntent), {
    kind: SUBMISSION.uncertain,
    intent: saleIntent,
  })
})

test('a shortage refusal must describe this exact sale', () => {
  const shortage = error(ERROR.insufficientStock, { date: sale.date, shortage: '1' })
  assert.deepEqual(
    classifyCommandReply(STATUS.conflict, shortage, saleIntent),
    rejected(saleIntent, shortage),
  )
  for (const failure of [
    { ...shortage, date: '2026-12-07' },
    { ...shortage, shortage: '3' },
    error(ERROR.insufficientStock, { shortage: '1' }),
  ]) {
    assert.deepEqual(classifyCommandReply(STATUS.conflict, failure, saleIntent), {
      kind: SUBMISSION.uncertain,
      intent: saleIntent,
    })
  }
})

test('known refusals keep their kind and do not apply across intent kinds', () => {
  const listing = error(ERROR.unknownListing, { field: 'market' })
  assert.deepEqual(
    classifyCommandReply(STATUS.unprocessableEntity, listing, saleIntent),
    rejected(saleIntent, listing),
  )
  assert.deepEqual(classifyCommandReply(STATUS.unprocessableEntity, listing, receiptIntent), {
    kind: SUBMISSION.uncertain,
    intent: receiptIntent,
  })
  const mismatch = error(ERROR.databaseMismatch)
  assert.deepEqual(classifyCommandReply(STATUS.conflict, mismatch, saleIntent), {
    kind: SUBMISSION.mismatch,
    intent: saleIntent,
  })
  const invalid = error(ERROR.invalidRequest)
  assert.deepEqual(
    classifyCommandReply(STATUS.badRequest, invalid, saleIntent),
    rejected(saleIntent, invalid),
  )
})

test('unexpected status or code stays uncertain', () => {
  const invalid = error(ERROR.invalidRequest)
  assert.deepEqual(classifyCommandReply(STATUS.internalError, invalid, saleIntent), {
    kind: SUBMISSION.uncertain,
    intent: saleIntent,
  })
  assert.deepEqual(classifyCommandReply(STATUS.conflict, invalid, saleIntent), {
    kind: SUBMISSION.uncertain,
    intent: saleIntent,
  })
})
