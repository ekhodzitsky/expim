import type { PoolClient } from 'pg'

import type { AllocationFact, SaleFact } from '../../report/types.ts'
import { integrityError } from '../storage-error.ts'

import {
  CLOSE_HISTORY,
  DECLARE_ALLOCATIONS,
  DECLARE_SALES,
  FETCH_ALLOCATIONS,
  FETCH_SALES,
} from './report-constants.ts'
import type { HistoryLinkRow, HistorySaleRow } from './report-types.ts'

function sale(row: HistorySaleRow): SaleFact {
  // A missing listing must fail verification even when the sale has no allocations.
  if (row.product_id === null || row.market === null || row.sku === null) integrityError()
  return {
    id: BigInt(row.id),
    date: row.date,
    productId: BigInt(row.product_id),
    market: row.market,
    sku: row.sku,
    quantity: BigInt(row.quantity),
    unitPrice: BigInt(row.unit_price),
    commission: BigInt(row.commission),
    logistics: BigInt(row.logistics),
    ads: BigInt(row.ads),
  }
}

// Pages sales and links through server-side cursors, ordered by (date, id), not by id alone.
export class ReportHistory {
  private readonly client: PoolClient
  private links: HistoryLinkRow[] = []
  private head: number

  constructor(client: PoolClient) {
    this.client = client
    this.head = 0
  }

  // Consume allocation rows only through the last sale of the current sales page.
  private async allocationsThrough(last: SaleFact): Promise<AllocationFact[]> {
    const allocations: AllocationFact[] = []
    for (;;) {
      if (this.head === this.links.length) {
        const { rows } = await this.client.query<HistoryLinkRow>(FETCH_ALLOCATIONS)
        this.links = rows
        this.head = 0
      }
      const row = this.links[this.head]
      if (!row || row.sale_date > last.date) return allocations
      const saleId = BigInt(row.sale_id)
      if (row.sale_date === last.date && saleId > last.id) return allocations
      this.head++
      allocations.push({
        saleId,
        receiptId: BigInt(row.receipt_id),
        quantity: BigInt(row.quantity),
      })
    }
  }

  // Yields sales pages with their allocations; any link beyond the last page is corruption.
  async *read(from: string) {
    await this.client.query(DECLARE_SALES, [from])
    await this.client.query(DECLARE_ALLOCATIONS, [from])
    for (;;) {
      const { rows } = await this.client.query<HistorySaleRow>(FETCH_SALES)
      const sales = rows.map(sale)
      const last = sales.at(-1)
      if (!last) break
      const allocations = await this.allocationsThrough(last)
      yield { sales, allocations }
    }
    const trailing =
      this.head < this.links.length ||
      (await this.client.query<HistoryLinkRow>(FETCH_ALLOCATIONS)).rows.length > 0
    await this.client.query(CLOSE_HISTORY)
    if (trailing) integrityError()
  }
}
