import { Fault, parseDay, type Period } from '@expim/contract'
import { FEE_KINDS, FIELD, UUID_PATTERN } from '@expim/contract/constants'

import { MAX_INPUT } from './constants.ts'
import type { HistoryCursor, ReceiptFact, SaleFact } from './types.ts'
import { ReportIntegrityError } from './report-integrity-error.ts'

// Invalid stored facts are an integrity error, never a user-facing refusal.
export function valid(condition: unknown): asserts condition {
  if (!condition) throw new ReportIntegrityError()
}

// Names and SKUs must carry at least one non-whitespace character.
export function text(value: unknown): asserts value is string {
  valid(typeof value === 'string' && value.trim())
}

// Stored quantities and ids fit in the signed 64-bit wire range and are positive.
export function positive(value: bigint) {
  valid(typeof value === 'bigint' && value > 0n && value <= MAX_INPUT)
}

function day(value: string) {
  try {
    parseDay(value, FIELD.date)
  } catch (error) {
    if (error instanceof Fault) throw new ReportIntegrityError()
    throw error
  }
}

// The report may only read a lower-case UUID database with ordered inclusive dates.
export function checkPeriod(id: string, { from, to }: Period) {
  valid(typeof id === 'string' && UUID_PATTERN.test(id) && id === id.toLowerCase())
  if (from !== null) day(from)
  if (to !== null) day(to)
  valid(!from || !to || from <= to)
}

// Rows must be unique and strictly ordered by (date, id), continuing the previous page.
export function checkHistory(
  rows: readonly (ReceiptFact | SaleFact)[],
  end: string | null,
  previous?: HistoryCursor,
): HistoryCursor | undefined {
  const ids = new Set<bigint>()
  let last = previous
  for (const row of rows) {
    positive(row.id)
    positive(row.productId)
    positive(row.quantity)
    day(row.date)
    valid(!end || row.date <= end)
    valid(!ids.has(row.id))
    ids.add(row.id)
    if (last) valid(last.date < row.date || (last.date === row.date && last.id < row.id))
    last = { date: row.date, id: row.id }
  }
  return last
}

// Prices are positive and every marketplace fee is a non-negative signed operand.
export function checkSale(row: SaleFact) {
  positive(row.unitPrice)
  for (const kind of FEE_KINDS) {
    const fee = row[kind]
    valid(typeof fee === 'bigint' && fee >= 0n && fee <= MAX_INPUT)
  }
}
