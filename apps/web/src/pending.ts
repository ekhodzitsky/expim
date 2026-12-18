import { isRecord } from '@expim/contract/decode'
import { PATH, UUID_PATTERN } from '@expim/contract/constants'

import { readIntent } from './intent.ts'

import { CLEARED_INTENT, STORAGE, SUBMISSION } from './constants.ts'
import type { Intent, Submission } from './types.ts'

function decode(value: unknown): Intent | undefined {
  if (!isRecord(value)) return
  const { databaseId, key, body, path } = value
  if (typeof databaseId !== 'string' || !UUID_PATTERN.test(databaseId)) return
  if (typeof key !== 'string' || !UUID_PATTERN.test(key)) return
  if (typeof body !== 'string') return
  if (path !== PATH.sales && path !== PATH.receipts) return
  const intent: Intent = { databaseId, key, body, path }
  readIntent(intent)
  return intent
}

// Restore only validated intents; legacy or damaged stored state blocks new submissions.
export function restore(): Submission {
  try {
    if (readStoredIntent(STORAGE.legacy) !== null) return { kind: SUBMISSION.legacy }
    const raw = readStoredIntent(STORAGE.pending)
    if (raw === null) return { kind: SUBMISSION.idle }
    return restoreIntent(raw)
  } catch {
    // When storage is unavailable, submit must persist the intent before any POST.
    return { kind: SUBMISSION.idle }
  }
}

function restoreIntent(raw: string): Submission {
  try {
    const intent = decode(JSON.parse(raw))
    if (intent) return { kind: SUBMISSION.uncertain, intent }
  } catch {
    // Invalid JSON and an invalid command both require manual review.
  }
  return { kind: SUBMISSION.damaged }
}

function readStoredIntent(key: string): string | null {
  const raw = sessionStorage.getItem(key)
  return raw === CLEARED_INTENT ? null : raw
}

// A tombstone is enough when storage refuses deletion and still prevents replay after reload.
export function clearStoredIntent(key: string): boolean {
  try {
    sessionStorage.removeItem(key)
    return true
  } catch {
    // When deletion fails, replacing the intent still prevents restoring it after reload.
    try {
      sessionStorage.setItem(key, CLEARED_INTENT)
      return true
    } catch {
      return false
    }
  }
}
