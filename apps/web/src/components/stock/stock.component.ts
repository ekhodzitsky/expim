import { Component, input } from '@angular/core'
import { formatMoney, type Report } from '@expim/contract'

import { date, nameOf } from '../../report.ts'
import { LotsComponent } from '../lots/lots.component.ts'

@Component({
  selector: 'expim-stock',
  imports: [LotsComponent],
  templateUrl: './stock.component.html',
})
export class StockComponent {
  readonly report = input.required<Report>()

  protected readonly date = date
  protected readonly nameOf = nameOf
  protected readonly money = formatMoney
}
