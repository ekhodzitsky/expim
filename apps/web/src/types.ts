import type { ApiError, Market, ReceiptInput, Result, SaleInput } from '@expim/contract'
import type { PATH } from '@expim/contract/constants'

import type { DETAIL } from './component-constants.ts'
import type { PAGE, PANEL, SUBMISSION } from './constants.ts'

export type Intent = {
  readonly databaseId: string
  readonly key: string
  readonly body: string
  readonly path: (typeof PATH)[keyof typeof PATH]
}

export type ParsedIntent =
  | { readonly path: (typeof PATH)['sales']; readonly input: SaleInput }
  | { readonly path: (typeof PATH)['receipts']; readonly input: ReceiptInput }
export type Detail = {
  readonly kind: (typeof DETAIL)[keyof typeof DETAIL]
  readonly market?: string
  readonly productId?: string
}
export type Page = (typeof PAGE)[keyof typeof PAGE]
export type Panel = (typeof PANEL)[keyof typeof PANEL] | Detail

export type SubmissionResult =
  | { readonly kind: typeof SUBMISSION.saved; readonly result: Result }
  | { readonly kind: typeof SUBMISSION.rejected; readonly intent: Intent; readonly error: ApiError }
  | { readonly kind: typeof SUBMISSION.mismatch; readonly intent: Intent }
  | { readonly kind: typeof SUBMISSION.uncertain; readonly intent: Intent }
export type Submission =
  | SubmissionResult
  | { readonly kind: typeof SUBMISSION.idle }
  | { readonly kind: typeof SUBMISSION.legacy }
  | { readonly kind: typeof SUBMISSION.damaged }
  | { readonly kind: typeof SUBMISSION.sending; readonly intent: Intent }
  | { readonly kind: typeof SUBMISSION.invalid; readonly error: ApiError }

export type Preparation =
  { readonly ok: true; readonly intent: Intent } | { readonly ok: false; readonly error: ApiError }

export type OperationDraft = Pick<ReceiptInput, 'date' | 'productId' | 'quantity'> & {
  readonly price: string
  readonly market: Market | ''
  readonly commission: string
  readonly logistics: string
  readonly ads: string
}
