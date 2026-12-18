import { Component, input } from '@angular/core'
import { formatMoney, type Allocation } from '@expim/contract'

import { Page } from '../../controls/page.ts'
import { ShowMoreComponent } from '../../controls/show-more/show-more.component.ts'
import { date } from '../../report.ts'

@Component({
  selector: 'expim-lots',
  imports: [ShowMoreComponent],
  templateUrl: './lots.component.html',
})
export class LotsComponent {
  readonly lots = input.required<readonly Allocation[]>()

  protected readonly date = date
  protected readonly money = formatMoney
  protected readonly page = new Page()
}
