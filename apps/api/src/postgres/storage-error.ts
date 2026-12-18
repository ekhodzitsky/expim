import { ERROR } from '@expim/contract/constants'

import { MESSAGE, RETRY_CODES } from './constants.ts'
import type { StorageCode } from './types.ts'

export class StorageError extends Error {
  readonly code: StorageCode
  constructor(code: StorageCode) {
    super(code === ERROR.busy ? MESSAGE.busy : MESSAGE.integrity)
    this.code = code
  }
}

export function integrityError(): never {
  throw new StorageError(ERROR.integrity)
}

// Drizzle wraps the driver error. Only translate known transaction failures.
export function isContention(error: unknown): boolean {
  const seen = new Set<Error>()
  let current: unknown = error
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current)
    if ('code' in current && typeof current.code === 'string') return RETRY_CODES.has(current.code)
    current = current.cause
  }
  return false
}
