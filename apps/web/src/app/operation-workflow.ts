import { computed, inject, Injectable, signal } from '@angular/core'

import { Command } from '../command.ts'
import { LOAD_ERROR, SUBMISSION } from '../constants.ts'
import type { OperationSubmission } from '../controls/operation/operation-types.ts'
import { confirmation, draftOf } from '../draft.ts'
import { Dashboard } from '../report.ts'
import type { Intent, OperationDraft } from '../types.ts'

@Injectable()
export class OperationWorkflow {
  private readonly dashboard = inject(Dashboard)
  private readonly cmd = inject(Command)
  private readonly notice = signal('')
  readonly note = this.notice.asReadonly()
  readonly foreign = computed((): boolean => {
    const report = this.dashboard.data
    const pending = this.cmd.pending
    return (
      this.cmd.kind === SUBMISSION.mismatch ||
      (!!pending && !!report && pending.databaseId !== report.databaseId)
    )
  })
  private readonly rejected = computed((): Intent | undefined => {
    const draft = this.cmd.rejected
    return draft?.databaseId === this.dashboard.data?.databaseId ? draft : undefined
  })
  readonly draft = computed((): OperationDraft | undefined => {
    const rejected = this.rejected()
    return rejected ? draftOf(rejected) : undefined
  })
  readonly submission = computed((): OperationSubmission => {
    const kind = this.cmd.kind
    if (
      kind === SUBMISSION.sending ||
      kind === SUBMISSION.uncertain ||
      kind === SUBMISSION.mismatch
    )
      return { kind }
    const error = kind !== SUBMISSION.rejected || this.rejected() ? this.cmd.error : undefined
    return { kind: SUBMISSION.idle, error }
  })

  clearNotice(): void {
    this.notice.set('')
  }

  // Ignore drafts that belong to another database; only a server-confirmed save may reload.
  async submit(intent: Intent, closeOperation: () => void): Promise<void> {
    if (this.foreign() || intent.databaseId !== this.dashboard.data?.databaseId) return
    const outcome = await this.cmd.submit(intent)
    if (!outcome) return
    switch (outcome.kind) {
      case SUBMISSION.mismatch:
        closeOperation()
        await this.dashboard.load()
        return
      case SUBMISSION.rejected:
        this.handleRejection(outcome.intent, closeOperation)
        return
      case SUBMISSION.saved:
        closeOperation()
        this.notice.set(confirmation(intent, this.dashboard.period))
        await this.dashboard.load()
        return
      case SUBMISSION.uncertain:
        return
    }
    return outcome satisfies never
  }

  // A rejection from the previous database must not refill a form for the current one.
  private handleRejection(intent: Intent, closeOperation: () => void): void {
    const report = this.dashboard.data
    if (!report || intent.databaseId === report.databaseId) return
    closeOperation()
    this.notice.set(LOAD_ERROR.foreignDraft)
  }
}
