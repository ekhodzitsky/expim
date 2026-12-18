import { Component, computed, input, output, signal } from '@angular/core'
import type { OnInit } from '@angular/core'
import type { Period } from '@expim/contract'
import { MAX_DATE, MIN_DATE } from '@expim/contract/constants'

import { BOUNDS_ERROR_ID } from '../../component-constants.ts'
import { DialogComponent } from '../dialog/dialog.component.ts'

@Component({
  selector: 'expim-period',
  imports: [DialogComponent],
  templateUrl: './period.component.html',
})
export class PeriodComponent implements OnInit {
  readonly period = input.required<Period>()
  readonly applied = output<Period>()
  readonly closed = output()
  protected readonly minDate = MIN_DATE
  protected readonly maxDate = MAX_DATE
  protected readonly errorId = BOUNDS_ERROR_ID
  protected readonly from = signal('')
  protected readonly to = signal('')
  protected readonly invalid = computed((): boolean =>
    Boolean(this.from() && this.to() && this.from() > this.to()),
  )

  ngOnInit(): void {
    const { from, to } = this.period()
    this.from.set(from ?? '')
    this.to.set(to ?? '')
  }

  protected submit(event: Event): void {
    event.preventDefault()
    if (!this.invalid()) this.applied.emit({ from: this.from() || null, to: this.to() || null })
  }
}
