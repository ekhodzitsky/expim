import { Component, input, output } from '@angular/core'

import { ENTRY_ERROR_ID } from '../../../component-constants.ts'
import { SUBMISSION } from '../../../constants.ts'
import { problem } from '../../../draft.ts'
import type { OperationSubmission } from '../operation-types.ts'

@Component({
  selector: 'expim-operation-submit',
  templateUrl: './operation-submit.component.html',
  styles: ':host { display: contents; }',
})
export class OperationSubmitComponent {
  readonly submission = input.required<OperationSubmission>()
  readonly retryRequested = output()
  protected readonly stages = SUBMISSION
  protected readonly errorId = ENTRY_ERROR_ID
  protected readonly problem = problem
}
