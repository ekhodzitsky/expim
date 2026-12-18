import { parseError, parseResult, type ApiError } from '@expim/contract'
import { ERROR, KIND, PATH, STATUS } from '@expim/contract/constants'

import { REFUSALS, SUBMISSION } from './constants.ts'
import { readIntent } from './intent.ts'
import type { Intent, SubmissionResult } from './types.ts'

function matchesIntent(error: ApiError, intent: Intent): boolean {
  if (error.code === ERROR.unknownListing) return intent.path === PATH.sales
  if (error.code !== ERROR.insufficientStock) return !error.date && !error.shortage
  if (intent.path !== PATH.sales || !error.date || !error.shortage) return false
  const parsed = readIntent(intent)
  return (
    parsed.path === PATH.sales &&
    error.date >= parsed.input.date &&
    BigInt(error.shortage) <= BigInt(parsed.input.quantity)
  )
}

// A reply is a known refusal only when its code and details describe this exact intent.
export function classifyCommandReply(
  status: number,
  body: unknown,
  intent: Intent,
): SubmissionResult {
  if (status === STATUS.ok || status === STATUS.created) {
    const expected = intent.path === PATH.sales ? KIND.sale : KIND.receipt
    const result = parseResult(body)
    if (result.kind === expected) return { kind: SUBMISSION.saved, result }
  }
  const allowed = REFUSALS.get(status)
  if (!allowed) return { kind: SUBMISSION.uncertain, intent }
  const error = parseError(body)
  if (!allowed.includes(error.code) || !matchesIntent(error, intent)) {
    return { kind: SUBMISSION.uncertain, intent }
  }
  if (error.code === ERROR.databaseMismatch) return { kind: SUBMISSION.mismatch, intent }
  return { kind: SUBMISSION.rejected, intent, error }
}
