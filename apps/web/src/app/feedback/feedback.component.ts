import { Component, inject, input, output } from '@angular/core'

import { Command } from '../../command.ts'
import { SUBMISSION } from '../../constants.ts'
import { caption, Dashboard } from '../../report.ts'
import { OperationWorkflow } from '../operation-workflow.ts'

@Component({
  selector: 'expim-feedback',
  templateUrl: './feedback.component.html',
  styles: ':host { display: contents; }',
})
export class FeedbackComponent {
  readonly operationOpen = input.required<boolean>()
  readonly retryRequested = output<void>()
  readonly repairRequested = output<void>()
  protected readonly dashboard = inject(Dashboard)
  protected readonly cmd = inject(Command)
  protected readonly workflow = inject(OperationWorkflow)
  protected readonly submissions = SUBMISSION
  protected readonly periodCaption = caption

  protected reload(): void {
    void this.dashboard.load()
  }
}
