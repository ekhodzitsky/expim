import type { ApiError, Product } from '@expim/contract'

import type { SUBMISSION } from '../../constants.ts'
import type { OperationDraft } from '../../types.ts'

export type OperationContext = {
  readonly databaseId: string
  readonly products: readonly Product[]
  readonly draft: OperationDraft | undefined
}

export type OperationSubmission =
  | { readonly kind: typeof SUBMISSION.idle; readonly error: ApiError | undefined }
  | {
      readonly kind:
        typeof SUBMISSION.sending | typeof SUBMISSION.uncertain | typeof SUBMISSION.mismatch
    }

export type OperationSelection = {
  readonly productId: string
  readonly market: string
}
