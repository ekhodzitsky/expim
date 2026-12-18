export type StoredOperation = {
  readonly id: string
  readonly command_id: string
  readonly kind: string
  readonly operation_id: string
}

export type StoredAllocation = {
  readonly sale_id: string
  readonly receipt_id: string
  readonly quantity: string
}

export type ComparisonTrial = {
  readonly operations: readonly StoredOperation[]
  readonly allocations: readonly StoredAllocation[]
}
