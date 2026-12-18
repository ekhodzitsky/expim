import { FIELD, KIND } from '@expim/contract/constants'
import { parseDay, parseSale, quantity } from '@expim/contract'

import { CommandInput } from '../domain/command-input.ts'
import { CommandOutcome } from '../domain/command-outcome.ts'

import { integrityError } from './storage-error.ts'
import type { StoredRefusal } from './types.ts'

export function decodeRefusal({ kind, payload, day, shortage }: StoredRefusal) {
  try {
    if (kind !== KIND.sale || shortage === null) integrityError()
    const sale = parseSale(JSON.parse(payload))
    const date = parseDay(day, FIELD.date)
    const amount = BigInt(quantity(shortage))
    // Later receipts can erase a historical shortage. The original bounds still apply.
    if (
      CommandInput.canonicalPayload(sale) !== payload ||
      date < sale.date ||
      amount > BigInt(sale.quantity)
    ) {
      integrityError()
    }
    return CommandOutcome.refused(date, amount)
  } catch {
    return integrityError()
  }
}
