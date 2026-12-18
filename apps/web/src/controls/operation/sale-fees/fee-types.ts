import type { FEES } from '../../../component-constants.ts'

type FeeField = (typeof FEES)[number]['field']
export type FeeAmounts = Readonly<Record<FeeField, string>>
export type FeeChange = {
  readonly field: FeeField
  readonly value: string
}
