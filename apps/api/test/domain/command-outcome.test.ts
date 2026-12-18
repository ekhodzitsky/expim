import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ERROR, FIELD, KIND } from '@expim/contract/constants'

import { CommandOutcome } from '../../src/domain/command-outcome.ts'

test('stock refusal reports the first missing day and quantity', () => {
  assert.deepEqual(CommandOutcome.refused('2026-12-06', 2n), {
    ok: false,
    error: {
      code: ERROR.insufficientStock,
      date: '2026-12-06',
      shortage: '2',
      message: 'Недостаточно товара на 06.12.2026. Не хватает 2 шт.',
    },
  })
})

test('saved outcome echoes the operation identifier and replay flag', () => {
  assert.deepEqual(CommandOutcome.saved(KIND.receipt, 2n, false), {
    ok: true,
    result: { kind: KIND.receipt, id: '2' },
    replayed: false,
  })
  assert.deepEqual(CommandOutcome.saved(KIND.sale, 9007199254740993n, true), {
    ok: true,
    result: { kind: KIND.sale, id: '9007199254740993' },
    replayed: true,
  })
})

test('lookup and key refusals carry their fields and owner messages', () => {
  assert.deepEqual(CommandOutcome.missingListing(), {
    ok: false,
    error: {
      code: ERROR.unknownListing,
      field: FIELD.market,
      message: 'Товар недоступен на этой площадке.',
    },
  })
  assert.deepEqual(CommandOutcome.missingProduct(), {
    ok: false,
    error: {
      code: ERROR.invalidField,
      field: FIELD.productId,
      message: 'Неизвестный товар.',
    },
  })
  assert.deepEqual(CommandOutcome.conflict(), {
    ok: false,
    error: { code: ERROR.keyConflict, message: 'Ключ уже использован для другой операции.' },
  })
})
