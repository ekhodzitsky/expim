import type { SaleInput, ReceiptInput, Result } from '@expim/contract/types'
import type { KIND, ERROR } from '@expim/contract/constants'

declare const prepared: unique symbol

export type Command =
  | {
      readonly kind: typeof KIND.sale
      readonly input: SaleInput
    }
  | {
      readonly kind: typeof KIND.receipt
      readonly input: ReceiptInput
    }

// Only CommandInput.prepare can mint the brand after key and payload checks.
export type Request = Command & {
  readonly key: string
  readonly payload: string
  readonly [prepared]: true
}

export type Saved = {
  readonly ok: true
  readonly result: Result
  readonly replayed: boolean
}

export type Incoming = {
  readonly kind: Result['kind']
  readonly input: unknown
}

type ValidationCode =
  typeof ERROR.invalidField | typeof ERROR.invalidRequest | typeof ERROR.outOfRange

type Rejection =
  | {
      readonly code: typeof ERROR.insufficientStock
      readonly date: string
      readonly shortage: string
    }
  | {
      readonly code: typeof ERROR.keyConflict
    }
  | {
      readonly code: typeof ERROR.unknownListing
      readonly field: string
    }

type ValidationError = {
  readonly code: ValidationCode
  readonly field?: string
}

type Refusal<Reason> = {
  readonly ok: false
  readonly error: Reason & {
    readonly message: string
  }
}

export type ValidationRefusal = Refusal<ValidationError>
export type Refused = Refusal<Rejection | ValidationError>

export type WriteResult = Saved | Refused
