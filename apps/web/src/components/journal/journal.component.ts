import { Component, input } from '@angular/core'
import { formatMoney, type Report } from '@expim/contract'

import { Page } from '../../controls/page.ts'
import { ShowMoreComponent } from '../../controls/show-more/show-more.component.ts'
import { date, nameOf } from '../../report.ts'
import { SalesComponent } from '../sales/sales.component.ts'

@Component({
  selector: 'expim-journal',
  imports: [SalesComponent, ShowMoreComponent],
  templateUrl: './journal.component.html',
  styleUrl: './journal.component.css',
})
export class JournalComponent {
  readonly report = input.required<Report>()

  protected readonly date = date
  protected readonly money = formatMoney
  protected readonly nameOf = nameOf
  protected readonly page = new Page()
}
