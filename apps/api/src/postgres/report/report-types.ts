import type { Report } from '@expim/contract'

import type { SaleFact } from '../../report/types.ts'

export type ReportSnapshot = {
  readonly id: string
  readonly finish: () => Report
}

export type HistorySaleRow = {
  readonly id: string
  readonly date: string
  readonly product_id: string | null
  readonly market: SaleFact['market'] | null
  readonly sku: string | null
  readonly quantity: string
  readonly unit_price: string
  readonly commission: string
  readonly logistics: string
  readonly ads: string
}

export type HistoryLinkRow = {
  readonly sale_date: string
  readonly sale_id: string
  readonly receipt_id: string
  readonly quantity: string
}
