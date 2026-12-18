import { Fault } from './fault.ts'
import {
  FIELD,
  STATUS,
  ERROR,
  MESSAGE,
  KIND,
  MARKET,
  MIN_DATE,
  DATE_PATTERN,
  UUID_PATTERN,
} from './constants.ts'
import * as units from './units.ts'
import type * as Contract from './types.ts'

function badRequest(): never {
  throw new Fault(STATUS.badRequest, {
    code: ERROR.invalidRequest,
    message: MESSAGE.invalidRequest,
  })
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Builds a strict decoder: missing, extra and malformed nested fields are rejected.
function shape<S extends Contract.Schema>(schema: S) {
  const entries = Object.entries(schema)
  // Reject unknown keys before parsing so two distinct bodies cannot silently share a key.
  function decode(
    value: unknown,
    output: Record<string, unknown>,
  ): asserts output is Contract.Decoded<S> {
    if (!isRecord(value) || Object.keys(value).some((key) => !Object.hasOwn(schema, key)))
      badRequest()
    for (const [key, parse] of entries) {
      if (!Object.hasOwn(value, key)) units.invalid(key)
      output[key] = parse(value[key], key)
    }
  }
  return (value: unknown): Contract.Decoded<S> => {
    const output = {}
    decode(value, output)
    return output
  }
}

function list<T>(parse: (entry: unknown) => T): Contract.Decoder<T[]> {
  return (items, field) =>
    Array.isArray(items) ? items.map((entry) => parse(entry)) : units.invalid(field)
}

function nullable<T>(parse: Contract.Decoder<T>): Contract.Decoder<T | null> {
  return (value, field) => (value === null ? null : parse(value, field))
}

function text(value: unknown, field: string) {
  return typeof value === 'string' && value.trim() ? value : units.invalid(field)
}

// The pattern is not enough: the calendar date must exist and stay above MIN_DATE.
export function parseDay(value: unknown, field: string) {
  const date = text(value, field)
  if (!DATE_PATTERN.test(date) || date < MIN_DATE) units.invalid(field)
  const parsed = new Date(date)
  if (!Number.isFinite(parsed.getTime()) || !parsed.toISOString().startsWith(date))
    units.invalid(field)
  return date
}

function bounds(period: Contract.Period): Contract.Period {
  if (period.from && period.to && period.from > period.to) badRequest()
  return period
}

export function parsePeriod(value: unknown): Contract.Period {
  if (!isRecord(value) || Object.keys(value).some((k) => k !== FIELD.from && k !== FIELD.to))
    badRequest()
  try {
    return bounds({
      from: Object.hasOwn(value, FIELD.from) ? parseDay(value.from, FIELD.from) : null,
      to: Object.hasOwn(value, FIELD.to) ? parseDay(value.to, FIELD.to) : null,
    })
  } catch {
    badRequest()
  }
}

function market(value: unknown): Contract.Market {
  return value === MARKET.ozon || value === MARKET.wb ? value : units.invalid(FIELD.market)
}

// Wire numbers are decimal strings; booleans, numbers and null never get coerced.
function wire<T>(parse: (value: string, field: string) => T): Contract.Decoder<T> {
  return (value, field) => (typeof value === 'string' ? parse(value, field) : units.invalid(field))
}

const amount = wire((value, field) => units.money(units.unsigned(value, field), field))
const fee = wire((value, field) => units.checkRange(units.expense(value, field), field))

const movement = {
  date: parseDay,
  productId: wire(units.productId),
  quantity: wire(units.quantity),
}
const receipt = { ...movement, unitCost: wire(units.price) }
const sale = {
  ...movement,
  market,
  unitPrice: wire(units.price),
  commission: fee,
  logistics: fee,
  ads: fee,
}
export const parseReceipt: (value: unknown) => Contract.ReceiptInput = shape(receipt)
export const parseSale: (value: unknown) => Contract.SaleInput = shape(sale)

const totals = {
  revenue: amount,
  cost: amount,
  commission: wire(units.expense),
  logistics: wire(units.expense),
  ads: wire(units.expense),
  expenses: amount,
  profit: wire(units.money),
  marginBp: nullable(wire(units.basisPoints)),
  expenseShareBp: nullable(
    wire((value, field) => units.basisPoints(units.unsigned(value, field), field)),
  ),
}
const allocation = shape({
  receiptId: wire(units.receiptId),
  date: parseDay,
  quantity: wire(units.quantity),
  unitCost: wire(units.price),
  value: amount,
})
const period = shape({ from: nullable(parseDay), to: nullable(parseDay) })
const productTotals = {
  ...totals,
  productId: wire(units.productId),
  soldQuantity: wire(units.totalQuantity),
  profitPerUnit: nullable(wire(units.money)),
  profitShareBp: nullable(wire(units.basisPoints)),
}
export const parseReport: (value: unknown) => Contract.Report = shape({
  databaseId: (value, field) => {
    const id = text(value, field)
    return UUID_PATTERN.test(id) ? id : units.invalid(field)
  },
  period: (v) => bounds(period(v)),
  asOf: nullable(parseDay),
  products: list(shape({ id: wire(units.productId), name: text, markets: list(market) })),
  totals: shape(totals),
  byProduct: list(shape(productTotals)),
  byMarket: list(shape({ ...totals, market })),
  receipts: list(shape({ ...receipt, id: wire(units.receiptId) })),
  sales: list(
    shape({ ...totals, ...sale, id: wire(units.saleId), sku: text, allocations: list(allocation) }),
  ),
  stock: list(
    shape({
      productId: wire(units.productId),
      quantity: wire(units.totalQuantity),
      value: amount,
      lots: list(allocation),
    }),
  ),
  stockValue: amount,
})

const result = shape({
  id: text,
  kind: (v): Contract.Result['kind'] =>
    v === KIND.sale || v === KIND.receipt ? v : units.invalid(FIELD.kind),
})

export function parseResult(value: unknown): Contract.Result {
  const { kind, id } = result(value)
  switch (kind) {
    case KIND.sale:
      return { kind, id: units.saleId(id, FIELD.id) }
    case KIND.receipt:
      return { kind, id: units.receiptId(id, FIELD.id) }
  }
  return kind satisfies never
}

export function parseError(value: unknown): Contract.ApiError {
  if (!isRecord(value)) badRequest()
  const error: Contract.ApiError = {
    code: text(value.code, FIELD.code),
    message: text(value.message, FIELD.message),
  }
  if (FIELD.field in value) error.field = text(value.field, FIELD.field)
  if (FIELD.date in value) error.date = parseDay(value.date, FIELD.date)
  if (FIELD.shortage in value) error.shortage = movement.quantity(value.shortage, FIELD.shortage)
  return error
}
