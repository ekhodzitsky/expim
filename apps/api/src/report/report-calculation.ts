import {
  price,
  saleId,
  productId as toProductId,
  quantity as toQuantity,
  type Period,
  type Report,
  type Sale,
  type Receipt,
} from '@expim/contract'

import { Catalog } from './catalog.ts'
import { Finances } from './finances.ts'
import { checkPeriod, checkHistory, checkSale, valid } from './invariants.ts'
import { Warehouse } from './warehouse.ts'
import type { Facts, AllocationFact, SaleFact, ReportOpening, HistoryCursor } from './types.ts'

// Replays receipts and sales in ledger order. Earlier sales consume lots but stay out of period rows.
export class ReportCalculation {
  private readonly warehouse: Warehouse
  private readonly finance: Finances
  private readonly catalog: Catalog
  private readonly products
  private readonly receipts: Receipt[] = []
  private readonly sales: Sale[] = []
  private readonly databaseId: string
  private readonly period: Period
  private latest: string
  private history: HistoryCursor | undefined
  private finished = false

  private constructor(databaseId: string, period: Period, { catalog, receipts }: ReportOpening) {
    checkPeriod(databaseId, period)
    checkHistory(receipts, period.to)
    this.databaseId = databaseId
    this.period = period
    this.latest = ''
    this.catalog = new Catalog(catalog)
    this.products = this.catalog.products()
    this.warehouse = new Warehouse(this.products)
    this.finance = new Finances(this.products)
    for (const row of receipts) {
      this.latest = row.date
      const receipt = this.warehouse.receive(row)
      if (!period.from || row.date >= period.from) this.receipts.push(receipt)
    }
  }

  static open(databaseId: string, period: Period, opening: ReportOpening): ReportCalculation {
    return new ReportCalculation(databaseId, period, opening)
  }

  // The result is omitted for sales before the period, but their FIFO consumption still counts.
  private addSale(row: SaleFact, links: readonly AllocationFact[]): void {
    const productId = toProductId(row.productId)
    const { date, unitPrice, market } = row
    if (date > this.latest) this.latest = date
    const details = !this.period.from || date >= this.period.from
    const consumption = this.warehouse.consume(productId, date, { links, details })
    valid(consumption.quantity === row.quantity)
    if (!consumption.details) return
    const totals = this.finance.sale(productId, market, {
      quantity: consumption.quantity,
      cost: consumption.cost,
      revenue: consumption.quantity * unitPrice,
      commission: row.commission,
      logistics: row.logistics,
      ads: row.ads,
    })
    this.sales.push({
      id: saleId(row.id),
      productId,
      date,
      market,
      sku: row.sku,
      unitPrice: price(unitPrice),
      quantity: toQuantity(consumption.quantity),
      allocations: consumption.allocations,
      ...totals,
    })
  }

  // One page must be sorted and must continue the cursor from the previous page.
  addSales(sales: readonly SaleFact[], allocations: readonly AllocationFact[]): void {
    if (this.finished) throw new Error('Report is already built')
    const next = checkHistory(sales, this.period.to, this.history)
    const links = Map.groupBy(allocations, (row) => row.saleId)
    for (const row of sales) {
      checkSale(row)
      this.catalog.check(row)
      this.addSale(row, links.get(row.id) ?? [])
      links.delete(row.id)
    }
    valid(links.size === 0)
    this.history = next
  }

  // A finished report is immutable: it cannot be extended or built again.
  build(): Report {
    if (this.finished) throw new Error('Report is already built')
    this.finished = true
    return {
      databaseId: this.databaseId,
      period: this.period,
      asOf: this.period.to ?? (this.latest || null),
      products: this.products,
      receipts: [...this.receipts],
      sales: [...this.sales],
      ...this.finance.summary(),
      ...this.warehouse.balances(),
    }
  }

  static calculate(databaseId: string, period: Period, facts: Facts): Report {
    const calculation = ReportCalculation.open(databaseId, period, facts)
    calculation.addSales(facts.sales, facts.allocations)
    return calculation.build()
  }
}
