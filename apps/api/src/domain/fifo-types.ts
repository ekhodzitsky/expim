import type { KIND } from '@expim/contract/constants'

declare const receipt: unique symbol
declare const sale: unique symbol

export type ReceiptMovementId = bigint & {
  readonly [receipt]: typeof KIND.receipt
}

export type SaleMovementId = bigint & {
  readonly [sale]: typeof KIND.sale
}

type MovementBase = {
  readonly date: string
  readonly quantity: bigint
}

type ReceiptMovement = MovementBase & {
  readonly kind: typeof KIND.receipt
  readonly id: ReceiptMovementId
}

type SaleMovement = MovementBase & {
  readonly kind: typeof KIND.sale
  readonly id: SaleMovementId
}

export type Movement = ReceiptMovement | SaleMovement

export type Allocation = {
  readonly receiptId: ReceiptMovementId
  readonly saleId: SaleMovementId
  readonly quantity: bigint
}

export type Shortage = {
  readonly date: string
  readonly shortage: bigint
}
