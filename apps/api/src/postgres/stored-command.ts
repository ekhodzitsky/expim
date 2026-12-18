import { KIND } from '@expim/contract/constants'
import { parseReceipt, parseSale } from '@expim/contract'

import { CommandInput } from '../domain/command-input.ts'

import { OUTCOME } from './constants.ts'
import { integrityError } from './storage-error.ts'
import { DEMO_FACTS, DEMO_PREFIX } from './stored-command-constants.ts'
import type { DemoFact, Fact } from './stored-command-types.ts'
import { decodeRefusal } from './stored-refusal.ts'

function movement(row: Fact) {
  switch (row.kind) {
    case KIND.sale:
      if (row.receipt !== null || row.sale !== row.expected) integrityError()
      return CommandInput.canonicalPayload(parseSale(row.actual))
    case KIND.receipt:
      if (row.sale !== null || row.receipt !== row.expected) integrityError()
      return CommandInput.canonicalPayload(parseReceipt(row.actual))
  }
  return integrityError()
}

function verifyDemo(row: Fact, demo: DemoFact, payload: string) {
  if (row.payload !== `${DEMO_PREFIX}${row.id}` || row.expected !== demo.id) integrityError()
  if (row.sku !== demo.sku || payload !== demo.payload) integrityError()
}

function confirm(row: Fact, demo?: DemoFact) {
  if (row.outcome !== OUTCOME.ok || !row.expected || [row.day, row.shortage].some(Boolean)) {
    integrityError()
  }
  const payload = movement(row)
  if (demo) verifyDemo(row, demo, payload)
  else if (payload !== row.payload) integrityError()
}

export function verifyStoredCommand(row: Fact): void {
  const demo = DEMO_FACTS.get(row.id)
  try {
    if (row.outcome !== OUTCOME.refused) return confirm(row, demo)
    if (demo || [row.receipt, row.sale, row.expected].some(Boolean)) integrityError()
    decodeRefusal(row)
  } catch {
    // Invalid database facts are storage failures, regardless of the decoder used.
    return integrityError()
  }
}
