import { Component, computed, inject, signal, type OnInit } from '@angular/core'
import type { ApiError, Period } from '@expim/contract'

import { Command } from '../command.ts'
import { DetailsComponent } from '../components/details/details.component.ts'
import { EfficiencyComponent } from '../components/efficiency/efficiency.component.ts'
import { JournalComponent } from '../components/journal/journal.component.ts'
import { OverviewComponent } from '../components/overview/overview.component.ts'
import { StockComponent } from '../components/stock/stock.component.ts'
import { PAGE, PANEL } from '../constants.ts'
import { OperationComponent } from '../controls/operation/operation.component.ts'
import { PeriodComponent } from '../controls/period/period.component.ts'
import { caption, Dashboard } from '../report.ts'
import type { Detail, Intent, Page, Panel } from '../types.ts'

import { FeedbackComponent } from './feedback/feedback.component.ts'
import { OperationWorkflow } from './operation-workflow.ts'

@Component({
  selector: 'expim-app',
  imports: [
    DetailsComponent,
    EfficiencyComponent,
    FeedbackComponent,
    JournalComponent,
    OperationComponent,
    OverviewComponent,
    PeriodComponent,
    StockComponent,
  ],
  providers: [Command, Dashboard, OperationWorkflow],
  templateUrl: './app.component.html',
})
export class AppComponent implements OnInit {
  protected readonly dashboard = inject(Dashboard)
  protected readonly cmd = inject(Command)
  protected readonly pages = PAGE
  protected readonly panels = PANEL
  protected readonly workflow = inject(OperationWorkflow)
  protected readonly tabs = Object.values(PAGE)
  protected readonly page = signal<Page>(PAGE.overview)
  protected readonly panel = signal<Panel | undefined>(undefined)
  protected readonly displayedPeriod = computed((): string =>
    caption(this.dashboard.data?.period ?? this.dashboard.period),
  )
  protected readonly detail = computed((): Detail | undefined => {
    const panel = this.panel()
    return typeof panel === 'object' ? panel : undefined
  })

  ngOnInit(): void {
    void this.dashboard.load()
  }

  protected close(): void {
    if (this.panel() === PANEL.operation) this.cmd.clearValidation()
    this.panel.set(undefined)
  }

  protected open(detail: Detail): void {
    this.panel.set(detail)
  }

  protected startOperation(): void {
    this.workflow.clearNotice()
    this.panel.set(PANEL.operation)
  }

  protected apply(period: Period): void {
    this.close()
    this.workflow.clearNotice()
    void this.dashboard.load(period)
  }

  protected updateValidation(error: ApiError | undefined): void {
    this.cmd.validate(error)
  }

  protected retry(): void {
    const intent = this.cmd.pending
    if (intent) this.send(intent)
  }

  protected send(intent: Intent): void {
    void this.workflow.submit(intent, (): void => this.closeOperation())
  }

  private closeOperation(): void {
    if (this.panel() === PANEL.operation) this.close()
  }
}
