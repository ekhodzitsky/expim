import { Component, computed, input, output } from '@angular/core'
import { formatMoney, formatBp, type Report } from '@expim/contract'

import { DETAIL, MIN_BAR_SCALE, PERCENT_SCALE } from '../../component-constants.ts'
import { date } from '../../report.ts'
import type { Detail } from '../../types.ts'
import { ProfitComponent } from '../profit/profit.component.ts'

@Component({
  selector: 'expim-overview',
  imports: [ProfitComponent],
  templateUrl: './overview.component.html',
})
export class OverviewComponent {
  readonly report = input.required<Report>()
  readonly opened = output<Detail>()

  protected readonly detail = DETAIL
  protected readonly date = date
  protected readonly money = formatMoney
  protected readonly bp = formatBp
  protected readonly scale = computed((): number =>
    Math.max(
      MIN_BAR_SCALE,
      ...this.report().byMarket.map((row: Report['byMarket'][number]): number =>
        Number(row.expenses),
      ),
    ),
  )

  protected width(expenses: string): number {
    return (Number(expenses) / this.scale()) * PERCENT_SCALE
  }
}
