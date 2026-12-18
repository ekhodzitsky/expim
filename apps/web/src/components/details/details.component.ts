import { Component, computed, input, output } from '@angular/core'
import { formatMoney, formatBp, type Report, type Sale, type Totals } from '@expim/contract'

import { DETAIL, DETAIL_LABELS } from '../../component-constants.ts'
import { DialogComponent } from '../../controls/dialog/dialog.component.ts'
import { caption, nameOf } from '../../report.ts'
import type { Detail } from '../../types.ts'
import { SalesComponent } from '../sales/sales.component.ts'
import { StockComponent } from '../stock/stock.component.ts'

@Component({
  selector: 'expim-details',
  imports: [DialogComponent, SalesComponent, StockComponent],
  templateUrl: './details.component.html',
})
export class DetailsComponent {
  readonly report = input.required<Report>()
  readonly detail = input.required<Detail>()
  readonly closed = output<void>()

  protected readonly kinds = DETAIL
  protected readonly caption = caption
  protected readonly money = formatMoney
  protected readonly bp = formatBp

  protected readonly title = computed((): string => {
    const { market, productId, kind } = this.detail()
    const group = market ?? (productId ? nameOf(this.report(), productId) : '')
    return `${DETAIL_LABELS[kind]}${group ? ` · ${group}` : ''}`
  })

  protected readonly totals = computed((): Totals | undefined => {
    const { productId, market } = this.detail()
    const report = this.report()
    if (productId)
      return report.byProduct.find(
        (row: Report['byProduct'][number]): boolean => row.productId === productId,
      )
    if (market)
      return report.byMarket.find(
        (row: Report['byMarket'][number]): boolean => row.market === market,
      )
    return report.totals
  })

  protected readonly sales = computed((): readonly Sale[] => {
    const { productId, market } = this.detail()
    return this.report().sales.filter(
      (sale: Sale): boolean =>
        (!productId || sale.productId === productId) && (!market || sale.market === market),
    )
  })
}
