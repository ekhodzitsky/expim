import type { Allocation, Market } from '@expim/contract'

import type { EMPTY_AMOUNTS } from './constants.ts'

export type Amounts = Record<keyof typeof EMPTY_AMOUNTS, bigint>

export type Lot = {
  id: bigint
  date: string
  price: bigint
  left: bigint
}

export type Queue = {
  lots: Lot[]
  cursor: number
}

export type CatalogEntry = {
  readonly id: bigint
  readonly name: string
  readonly market: Market | null
  readonly sku: string | null
}

type Movement = {
  readonly id: bigint
  readonly productId: bigint
  readonly date: string
  readonly quantity: bigint
}

export type ReceiptFact = Movement & {
  readonly unitCost: bigint
}

export type SaleFact = Movement & {
  readonly market: Market
  readonly sku: string
  readonly unitPrice: bigint
  readonly commission: bigint
  readonly logistics: bigint
  readonly ads: bigint
}

export type AllocationFact = {
  readonly saleId: bigint
  readonly receiptId: bigint
  readonly quantity: bigint
}

// Both histories include all movements through the cutoff in date and ID order.
// Links within one sale must follow the order of its receipts.
export type Facts = {
  readonly catalog: readonly CatalogEntry[]
  readonly sales: readonly SaleFact[]
  readonly receipts: readonly ReceiptFact[]
  readonly allocations: readonly AllocationFact[]
}

export type ReportOpening = Pick<Facts, 'catalog' | 'receipts'>

export type HistoryCursor = {
  readonly date: string
  readonly id: bigint
}

export type Consumption =
  | {
      readonly details: false
      readonly quantity: bigint
    }
  | {
      readonly details: true
      readonly quantity: bigint
      readonly cost: bigint
      readonly allocations: readonly Allocation[]
    }

export type SaleConsumption = {
  readonly links: readonly AllocationFact[]
  readonly details: boolean
}
