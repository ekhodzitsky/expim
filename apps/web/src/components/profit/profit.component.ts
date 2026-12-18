import { Component, computed, input, output } from '@angular/core'
import { WIRE_MINUS, ZERO } from '@expim/contract/constants'
import { formatMoney, formatBp, type Totals } from '@expim/contract'

import { DETAIL, PROFIT_GROUPS, FEES } from '../../component-constants.ts'
import type { Detail } from '../../types.ts'

@Component({
  selector: 'expim-profit',
  templateUrl: './profit.component.html',
  styles: ':host { display: contents; }',
})
export class ProfitComponent {
  readonly totals = input.required<Totals>()
  readonly opened = output<Detail>()

  protected readonly detail = DETAIL
  protected readonly money = formatMoney
  protected readonly bp = formatBp
  protected readonly groups = PROFIT_GROUPS
  protected readonly fees = FEES
  protected readonly loss = computed((): boolean => this.totals().profit.startsWith(WIRE_MINUS))
  protected readonly showDistribution = computed(
    (): boolean => !this.loss() && this.totals().revenue !== ZERO,
  )
  protected readonly grow = Number
}
