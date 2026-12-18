import { parseReceipt, parseSale } from '@expim/contract'
import { PATH } from '@expim/contract/constants'

import type { Intent, ParsedIntent } from './types.ts'

export function readIntent(intent: Intent): ParsedIntent {
  const data: unknown = JSON.parse(intent.body)
  switch (intent.path) {
    case PATH.sales:
      return { path: PATH.sales, input: parseSale(data) }
    case PATH.receipts:
      return { path: PATH.receipts, input: parseReceipt(data) }
  }
  return intent.path satisfies never
}
