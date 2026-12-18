import type { Report } from '@expim/contract'

export type MarketTotals = Report['byMarket'][number]
export type ProductTotals = Report['byProduct'][number]

export type EfficiencyRow = {
  readonly id: string
  readonly name: string
  readonly values: readonly string[]
}
