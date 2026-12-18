import { Injectable, signal } from '@angular/core'
import type { ApiError } from '@expim/contract'

import { sendCommand } from './command-request.ts'
import { STORAGE, STORAGE_CLEANUP_ERROR, STORAGE_ERROR, SUBMISSION } from './constants.ts'
import { clearStoredIntent, restore } from './pending.ts'
import type { Intent, Submission, SubmissionResult } from './types.ts'

@Injectable()
export class Command {
  private readonly state = signal<Submission>(restore())
  private readonly discardError = signal<ApiError | undefined>(undefined)
  readonly cleanupError = this.discardError.asReadonly()
  get kind(): Submission['kind'] {
    return this.state().kind
  }

  get pending(): Intent | undefined {
    const state = this.state()
    switch (state.kind) {
      case SUBMISSION.sending:
      case SUBMISSION.uncertain:
      case SUBMISSION.mismatch:
        return state.intent
      case SUBMISSION.legacy:
      case SUBMISSION.damaged:
      case SUBMISSION.idle:
      case SUBMISSION.saved:
      case SUBMISSION.invalid:
      case SUBMISSION.rejected:
        return undefined
    }
    return state satisfies never
  }
  get busy(): boolean {
    return this.kind === SUBMISSION.sending
  }

  get error(): ApiError | undefined {
    const state = this.state()
    return 'error' in state ? state.error : undefined
  }
  get rejected(): Intent | undefined {
    const state = this.state()
    return state.kind === SUBMISSION.rejected ? state.intent : undefined
  }

  get blocked(): boolean {
    return this.kind === SUBMISSION.legacy || this.kind === SUBMISSION.damaged || !!this.pending
  }

  validate(error?: ApiError): void {
    if (this.blocked) return
    this.state.set(error ? { kind: SUBMISSION.invalid, error } : { kind: SUBMISSION.idle })
  }
  clearValidation(): void {
    if (this.kind === SUBMISSION.invalid) this.state.set({ kind: SUBMISSION.idle })
  }

  discard(): void {
    if (this.busy) return
    const key = this.kind === SUBMISSION.legacy ? STORAGE.legacy : STORAGE.pending
    if (!clearStoredIntent(key)) {
      this.discardError.set(STORAGE_CLEANUP_ERROR)
      return
    }
    this.discardError.set(undefined)
    this.state.set(restore())
  }

  // Any pending intent blocks a fresh submit; only retrying the same uncertain intent is allowed.
  async submit(intent: Intent): Promise<SubmissionResult | undefined> {
    if (this.blocked && !(this.kind === SUBMISSION.uncertain && intent === this.pending)) return
    // Persist before the POST. A reload after commit must replay this key, not create another.
    if (!this.pending) {
      try {
        sessionStorage.setItem(STORAGE.pending, JSON.stringify(intent))
      } catch {
        this.validate(STORAGE_ERROR)
        return
      }
    }
    this.discardError.set(undefined)
    this.state.set({ kind: SUBMISSION.sending, intent })
    const outcome = await submitStored(intent)
    this.state.set(outcome)
    return outcome
  }
}
async function submitStored(intent: Intent): Promise<SubmissionResult> {
  const outcome = await sendCommand(intent).catch((): SubmissionResult => ({
    kind: SUBMISSION.uncertain,
    intent,
  }))
  // A known result remains authoritative when neither storage cleanup operation succeeds.
  if (outcome.kind === SUBMISSION.saved || outcome.kind === SUBMISSION.rejected)
    clearStoredIntent(STORAGE.pending)
  return outcome
}
