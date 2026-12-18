import { MAX_INT64 } from '@expim/contract/constants'

// Empty totals start every group before sales are added.
export const EMPTY_AMOUNTS = Object.freeze({
  revenue: 0n,
  cost: 0n,
  commission: 0n,
  logistics: 0n,
  ads: 0n,
  quantity: 0n,
})

// Largest stored operand allowed by the wire contract.
export const MAX_INPUT = BigInt(MAX_INT64)
