import type { KIND } from '@expim/contract/constants'

import type { SaleMovementId } from '../../domain/fifo-types.ts'
import type { Request } from '../../domain/types.ts'

export type SaleRequest = Extract<
  Request,
  {
    kind: typeof KIND.sale
  }
>

export type ReceiptRequest = Extract<
  Request,
  {
    kind: typeof KIND.receipt
  }
>

export type SaleToAppend = {
  readonly id: SaleMovementId
  readonly date: string
  readonly quantity: bigint
}

export type AppendAnchor = {
  readonly receipt_date: string | null
  readonly sale_date: string | null
  readonly sale_quantity: string | null
  readonly allocated: string
  readonly links_valid: boolean
  readonly anchor_id: string | null
  readonly anchor_date: string | null
}

export type LotPosition = {
  readonly id: bigint
  readonly date: string
}

export type AppendLot = {
  readonly id: string
  readonly date: string
  readonly quantity: string
  readonly used: string
  readonly links_valid: boolean
}
