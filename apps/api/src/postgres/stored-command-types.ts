import type { Result } from '@expim/contract/types'

import type { Outcome } from './types.ts'

export type Fact = {
  readonly id: string
  readonly kind: Result['kind']
  readonly outcome: Outcome
  readonly payload: string
  readonly day: string | null
  readonly shortage: string | null
  readonly expected: string | null
  readonly receipt: string | null
  readonly sale: string | null
  readonly sku: string | null
  readonly actual: unknown
}

export type DemoFact = {
  readonly id: string
  readonly sku: string | null
  readonly payload: string
}
