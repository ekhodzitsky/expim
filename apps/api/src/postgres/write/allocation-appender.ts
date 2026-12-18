import type { PoolClient } from 'pg'

import { Fifo } from '../../domain/fifo.ts'
import type { Allocation } from '../../domain/fifo-types.ts'

import {
  APPEND_ANCHOR,
  APPEND_LOTS,
  APPEND_LOT_PAGE,
  APPEND_LOT_PAGES,
  START_OF_LOTS,
} from './write-constants.ts'
import type { AppendAnchor, AppendLot, LotPosition, SaleToAppend } from './write-types.ts'

// Fast append path: it may extend only the last used lot and otherwise asks for full replay.
export class AllocationAppender {
  private readonly client: PoolClient

  constructor(client: PoolClient) {
    this.client = client
  }

  private async anchor(product: bigint, sale: SaleToAppend): Promise<LotPosition | undefined> {
    const { rows } = await this.client.query<AppendAnchor>(APPEND_ANCHOR, [product, sale.id])
    const [row] = rows
    if (!row || (row.receipt_date && row.receipt_date >= sale.date)) return
    if (!row.sale_date) return START_OF_LOTS
    if (
      row.sale_date >= sale.date ||
      !row.links_valid ||
      row.allocated !== row.sale_quantity ||
      !row.anchor_id ||
      !row.anchor_date
    ) {
      return
    }
    return { id: BigInt(row.anchor_id), date: row.anchor_date }
  }

  private async page(product: bigint, position: LotPosition): Promise<AppendLot[]> {
    const { rows } = await this.client.query<AppendLot>(APPEND_LOTS, [
      product,
      position.date,
      position.id,
      APPEND_LOT_PAGE,
    ])
    return rows
  }

  private available(lot: AppendLot, anchor: boolean): bigint | undefined {
    const used = BigInt(lot.used)
    const available = BigInt(lot.quantity) - used
    return lot.links_valid && available >= 0n && (anchor || !used) ? available : undefined
  }

  // Under the product lock, only the last used lot can have both old links and stock.
  // An uncertain anchor or a shortage is left to the full replay before any links are written.
  async build(product: bigint, sale: SaleToAppend): Promise<Allocation[] | undefined> {
    const anchor = await this.anchor(product, sale)
    if (!anchor) return
    let position = { date: anchor.date, id: anchor.id ? anchor.id - 1n : 0n }
    let needed = sale.quantity
    const links: Allocation[] = []
    for (let page = 0; page < APPEND_LOT_PAGES; page++) {
      const lots = await this.page(product, position)
      for (const lot of lots) {
        const id = Fifo.receiptMovementId(BigInt(lot.id))
        const available = this.available(lot, id === anchor.id)
        if (available === undefined) return
        position = { date: lot.date, id }
        if (!available) continue
        const quantity = available < needed ? available : needed
        links.push({ saleId: sale.id, receiptId: id, quantity })
        needed -= quantity
        if (!needed) return links
      }
      if (lots.length < APPEND_LOT_PAGE) return
    }
    return undefined
  }
}
