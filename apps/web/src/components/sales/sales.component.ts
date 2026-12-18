import { Component, input } from '@angular/core'
import { WIRE_MINUS } from '@expim/contract/constants'
import { formatMoney, formatBp, type Report, type Sale } from '@expim/contract'

import { Page } from '../../controls/page.ts'
import { ShowMoreComponent } from '../../controls/show-more/show-more.component.ts'
import { date, nameOf } from '../../report.ts'
import { LotsComponent } from '../lots/lots.component.ts'

@Component({
  selector: 'expim-sales',
  imports: [LotsComponent, ShowMoreComponent],
  templateUrl: './sales.component.html',
})
export class SalesComponent {
  readonly report = input.required<Report>()
  readonly sales = input.required<readonly Sale[]>()

  protected readonly date = date
  protected readonly nameOf = nameOf
  protected readonly money = formatMoney
  protected readonly bp = formatBp
  protected readonly minus = WIRE_MINUS
  protected readonly page = new Page()
}
