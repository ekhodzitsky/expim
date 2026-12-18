import { Component, computed, input, output, signal } from '@angular/core'
import { DISPLAY_MINUS } from '@expim/contract/constants'
import { formatMoney as money, formatBp as bp, type Report } from '@expim/contract'

import { DETAIL, MARKET_LABELS, PRODUCT_LABELS } from '../../component-constants.ts'
import { nameOf } from '../../report.ts'
import type { Detail } from '../../types.ts'

import type { EfficiencyRow, MarketTotals, ProductTotals } from './efficiency-types.ts'

@Component({
  selector: 'expim-efficiency',
  templateUrl: './efficiency.component.html',
  styleUrl: './efficiency.component.css',
})
export class EfficiencyComponent {
  readonly report = input.required<Report>()
  readonly opened = output<Detail>()

  protected readonly products = signal(true)
  protected readonly minus = DISPLAY_MINUS
  protected readonly labels = computed((): readonly string[] =>
    this.products() ? PRODUCT_LABELS : MARKET_LABELS,
  )
  protected readonly missingShare = computed((): boolean =>
    this.report().byProduct.some((row: ProductTotals): boolean => row.profitShareBp === null),
  )
  protected readonly missingMargin = computed((): boolean =>
    (this.products() ? this.report().byProduct : this.report().byMarket).some(
      (row: ProductTotals | MarketTotals): boolean => row.marginBp === null,
    ),
  )
  protected readonly rows = computed((): readonly EfficiencyRow[] =>
    this.products() ? this.productRows() : this.marketRows(),
  )

  protected open(id: string): void {
    this.opened.emit(
      this.products() ? { kind: DETAIL.group, productId: id } : { kind: DETAIL.group, market: id },
    )
  }

  private productRows(): readonly EfficiencyRow[] {
    const report = this.report()
    return report.byProduct.map((row: ProductTotals): EfficiencyRow => ({
      id: row.productId,
      name: nameOf(report, row.productId),
      values: [
        row.soldQuantity,
        money(row.revenue),
        money(row.profit),
        bp(row.marginBp),
        money(row.profitPerUnit),
        bp(row.profitShareBp),
        money(row.expenses),
      ],
    }))
  }

  private marketRows(): readonly EfficiencyRow[] {
    return this.report().byMarket.map((row: MarketTotals): EfficiencyRow => ({
      id: row.market,
      name: row.market,
      values: [
        money(row.revenue),
        money(row.cost),
        money(row.expenses),
        money(row.profit),
        bp(row.marginBp),
      ],
    }))
  }
}
