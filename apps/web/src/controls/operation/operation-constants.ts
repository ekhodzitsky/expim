import { FIELD, MAX_DATE, MIN_DATE } from '@expim/contract/constants'

import { ENTRY_ERROR_ID, QUANTITY_PATTERN } from '../../component-constants.ts'

// Form field names and bounds derived from the shared contract.
export const OPERATION_FIELDS = {
  name: FIELD,
  minDate: MIN_DATE,
  maxDate: MAX_DATE,
  quantityPattern: QUANTITY_PATTERN,
  errorId: ENTRY_ERROR_ID,
} as const
