import { Fault, parseRubles, parseReceipt, parseSale } from '@expim/contract'
import type { ApiError, Money, Period, ReceiptInput, SaleInput } from '@expim/contract'
import { FIELD, ZERO, KOPECK_DIGITS, PATH, STATUS, ZERO_FRACTION } from '@expim/contract/constants'

import { readIntent } from './intent.ts'
import { date } from './report.ts'
import type { Intent, OperationDraft, Preparation } from './types.ts'

function amount(raw: string, field: string): Money {
  try {
    return parseRubles(raw.trim())
  } catch (error) {
    if (error instanceof Fault)
      throw new Fault(STATUS.unprocessableEntity, { ...error.error, field })
    throw error
  }
}

// Turn form text into a validated wire intent; only Fault is expected and is returned as data.
export function prepare(form: HTMLFormElement, sale: boolean, databaseId: string): Preparation {
  try {
    const body = JSON.stringify(readMovement(form, sale))
    const path = sale ? PATH.sales : PATH.receipts
    return { ok: true, intent: { databaseId, body, path, key: crypto.randomUUID() } }
  } catch (error) {
    if (!(error instanceof Fault)) throw error
    return { ok: false, error: error.error }
  }
}

function readMovement(form: HTMLFormElement, sale: boolean): ReceiptInput | SaleInput {
  const values = new FormData(form)
  const read = (name: string): string => String(values.get(name) ?? '')
  const movement = {
    date: read(FIELD.date),
    productId: read(FIELD.productId),
    quantity: read(FIELD.quantity),
  }
  const price = amount(read(FIELD.price), FIELD.price)
  if (!sale) return parseReceipt({ ...movement, unitCost: price })
  return parseSale({
    ...movement,
    unitPrice: price,
    market: read(FIELD.market),
    commission: amount(read(FIELD.commission), FIELD.commission),
    logistics: amount(read(FIELD.logistics), FIELD.logistics),
    ads: amount(read(FIELD.ads), FIELD.ads),
  })
}

function rubles(amount: string): string {
  const digits = amount.padStart(KOPECK_DIGITS + 1, ZERO)
  return digits.endsWith(ZERO_FRACTION)
    ? digits.slice(0, -KOPECK_DIGITS)
    : `${digits.slice(0, -KOPECK_DIGITS)},${digits.slice(-KOPECK_DIGITS)}`
}

// Rebuild editable ruble text from a stored wire intent without trusting the original form.
export function draftOf(intent: Intent): OperationDraft {
  const parsed = readIntent(intent)
  if (parsed.path === PATH.receipts) {
    const row = parsed.input
    return {
      ...row,
      price: rubles(row.unitCost),
      market: '',
      commission: ZERO,
      logistics: ZERO,
      ads: ZERO,
    }
  }
  const row = parsed.input
  return {
    ...row,
    price: rubles(row.unitPrice),
    commission: rubles(row.commission),
    logistics: rubles(row.logistics),
    ads: rubles(row.ads),
  }
}
// A saved command may fall outside the visible period, so the notice says so explicitly.
export function confirmation(intent: Intent, { from, to }: Period): string {
  const day = draftOf(intent).date
  const outside = (from && day < from) || (to && day > to)
  const label =
    intent.path === PATH.sales
      ? `Продажа от ${date(day)} сохранена`
      : `Поступление от ${date(day)} сохранено`
  return outside ? `${label} за пределами периода` : label
}
export function problem(error: ApiError): string {
  if (error.shortage && error.date) return `${date(error.date)}: не хватает ${error.shortage} шт.`
  return error.message
}
