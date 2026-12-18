import {
  FAILURE_EVENT,
  FAILURE_REASON,
  MAX_FAILURE_DEPTH,
  SYSTEM_FAILURES,
} from './server-constants.ts'
import { InvalidPortError } from './invalid-port-error.ts'
import type { StartupStage } from './server-types.ts'

export function failureReason(error: unknown): string {
  for (let depth = 0; depth < MAX_FAILURE_DEPTH && error instanceof Error; depth++) {
    if (error instanceof InvalidPortError) return FAILURE_REASON.invalidPort
    const code = 'code' in error && typeof error.code === 'string' ? error.code : undefined
    const reason = code && SYSTEM_FAILURES.get(code)
    if (reason) return reason
    error = error.cause
  }
  return FAILURE_REASON.unknown
}

export function failure(stage: StartupStage, reason: string): void {
  // Avoid logging exception messages, stack traces, request data, or connection configuration.
  console.error(JSON.stringify({ event: FAILURE_EVENT, stage, reason }))
}
