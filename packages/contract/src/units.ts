import {
  ERROR,
  FIELD,
  INTEGER_PATTERN,
  MAX_INT64,
  MESSAGE,
  STATUS,
  UNSIGNED_PATTERN,
  ZERO,
} from './constants.ts'
import { Fault } from './fault.ts'
import type {
  BasisPoints,
  Expense,
  Money,
  Price,
  ProductId,
  Quantity,
  ReceiptId,
  SaleId,
  TotalQuantity,
} from './types.ts'

export function invalid(field: string): never {
  throw new Fault(STATUS.unprocessableEntity, {
    code: ERROR.invalidField,
    field,
    message: MESSAGE.invalidField,
  })
}

export function checkRange<T extends string>(digits: T, field: string): T {
  if (
    digits.length > MAX_INT64.length ||
    (digits.length === MAX_INT64.length && digits > MAX_INT64)
  ) {
    throw new Fault(STATUS.unprocessableEntity, {
      code: ERROR.outOfRange,
      field,
      message: MESSAGE.outOfRange,
    })
  }
  return digits
}

export function unsigned(value: string, field: string) {
  return UNSIGNED_PATTERN.test(value) ? value : invalid(field)
}

function signed(value: string, field: string) {
  return INTEGER_PATTERN.test(value) ? value : invalid(field)
}

function positive(value: string, field: string) {
  if (value === ZERO) invalid(field)
  return checkRange(unsigned(value, field), field)
}

// A unit tag is earned only after validating the exact digits, including values above 2^53.
function unit<T extends string>(validate: (value: string, field: string) => string, name: string) {
  function check(value: string, field: string): asserts value is T {
    validate(value, field)
  }
  return (value: string | bigint, field = name): T => {
    if (typeof value !== 'string' && typeof value !== 'bigint') invalid(field)
    const digits = String(value)
    check(digits, field)
    return digits
  }
}

export const money = unit<Money>(signed, FIELD.amount)
export const price = unit<Price>(positive, FIELD.price)
export const expense = unit<Expense>(unsigned, FIELD.expense)
export const basisPoints = unit<BasisPoints>(signed, FIELD.basisPoints)
export const totalQuantity = unit<TotalQuantity>(unsigned, FIELD.soldQuantity)
export const quantity = unit<Quantity>(positive, FIELD.quantity)
export const productId = unit<ProductId>(positive, FIELD.productId)
export const saleId = unit<SaleId>(positive, FIELD.saleId)
export const receiptId = unit<ReceiptId>(positive, FIELD.receiptId)
