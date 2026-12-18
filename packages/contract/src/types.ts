import type { MARKET, KIND, FEE_KINDS } from './constants.ts'

declare const unit: unique symbol
declare const constraint: unique symbol

// Tags distinguish wire units at compile time; the JSON value remains a plain string.
type Wire<Tag extends string> = string & {
  readonly [unit]: Tag
}

// Money is always integer kopecks: prices are positive, while fee amounts may be zero.

export type Money = Wire<'kopecks'>

export type Price = Money & {
  readonly [constraint]: 'positive'
}

export type Expense = Money & {
  readonly [constraint]: 'nonnegative'
}

// Ruble text is raw user input and exists only until parseRubles returns Money.
export type Rubles = Wire<'rubles'>

// Movement and allocation quantities are positive whole units.
export type TotalQuantity = Wire<'units'>

export type Quantity = TotalQuantity & {
  readonly [constraint]: 'positive'
}

// Ratios use integer basis points: one percent is 100 and 100% is 10_000.
export type BasisPoints = Wire<'bp'>

// Named identifiers prevent passing a sale id where a receipt id is expected.
export type ProductId = Wire<'product'>

export type ReceiptId = Wire<'receipt'>

export type SaleId = Wire<'sale'>

export type Market = (typeof MARKET)[keyof typeof MARKET]

export type Product = {
  readonly id: ProductId
  readonly name: string
  readonly markets: readonly Market[]
}

// Calendar bounds are inclusive; null leaves that side of the period open.
export type Period = {
  readonly from: string | null
  readonly to: string | null
}

// Fields shared by both command kinds; decoders own date and numeric validation.
type Movement = {
  readonly date: string
  readonly productId: ProductId
  readonly quantity: Quantity
}

type Expenses = Readonly<Record<(typeof FEE_KINDS)[number], Expense>>

export type ReceiptInput = Movement & {
  readonly unitCost: Price
}

export type SaleInput = Movement &
  Expenses & {
    readonly market: Market
    readonly unitPrice: Price
  }

// A null ratio means its denominator is zero; it is not an absent value.
export type Totals = Expenses & {
  readonly revenue: Money
  readonly cost: Money
  readonly expenses: Money
  readonly profit: Money
  readonly marginBp: BasisPoints | null
  readonly expenseShareBp: BasisPoints | null
}

type ProductTotals = Totals & {
  readonly productId: ProductId
  readonly soldQuantity: TotalQuantity
  readonly profitPerUnit: Money | null
  readonly profitShareBp: BasisPoints | null
}

type MarketTotals = Totals & {
  readonly market: Market
}

// One FIFO lot slice: date and unitCost are copied from the consumed receipt.
export type Allocation = {
  readonly receiptId: ReceiptId
  readonly date: string
  readonly quantity: Quantity
  readonly unitCost: Price
  readonly value: Money
}

// A sale is stored with its frozen price, expense totals and consumed lots.
export type Sale = SaleInput &
  Totals & {
    readonly id: SaleId
    readonly sku: string
    readonly allocations: readonly Allocation[]
  }

export type Receipt = ReceiptInput & {
  readonly id: ReceiptId
}

export type Stock = {
  readonly productId: ProductId
  readonly quantity: TotalQuantity
  readonly value: Money
  readonly lots: readonly Allocation[]
}

// A report is a validated snapshot: asOf is the period end, or the latest movement if open.
export type Report = {
  readonly databaseId: string
  readonly period: Period
  readonly asOf: string | null
  readonly products: readonly Product[]
  readonly totals: Totals
  readonly byProduct: readonly ProductTotals[]
  readonly byMarket: readonly MarketTotals[]
  readonly receipts: readonly Receipt[]
  readonly sales: readonly Sale[]
  readonly stock: readonly Stock[]
  readonly stockValue: Money
}

export type Result =
  | {
      readonly kind: typeof KIND.sale
      readonly id: SaleId
    }
  | {
      readonly kind: typeof KIND.receipt
      readonly id: ReceiptId
    }

// Error envelope shared by HTTP failures; optional fields explain validation or shortage.
export type ApiError = {
  code: string
  message: string
  field?: string
  date?: string
  shortage?: string
}

export type Decoder<T> = (value: unknown, field: string) => T

export type Schema = Record<string, Decoder<unknown>>

export type Decoded<S extends Schema> = {
  [K in keyof S]: ReturnType<S[K]>
}
