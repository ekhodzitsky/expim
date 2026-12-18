import { productId, type ProductId, type Product, type Market } from '@expim/contract'
import { MARKET } from '@expim/contract/constants'

import type { CatalogEntry, SaleFact } from './types.ts'
import { positive, text, valid } from './invariants.ts'

// Builds product and listing lookups from catalog rows and rejects ambiguous SKU links.
export class Catalog {
  private readonly productsById = new Map<ProductId, Product>()
  private readonly listings = new Map<Market, Map<string, bigint>>()

  constructor(entries: readonly CatalogEntry[]) {
    for (const entry of entries) this.add(entry)
  }

  private add({ id, name, market, sku }: CatalogEntry) {
    positive(id)
    text(name)
    const key = productId(id)
    const previous = this.productsById.get(key)
    if (market === null) {
      valid(sku === null && !previous)
      this.productsById.set(key, { id: key, name, markets: [] })
      return
    }
    text(sku)
    valid(market === MARKET.ozon || market === MARKET.wb)
    const markets = previous?.markets ?? []
    if (previous) valid(previous.name === name && markets.length && !markets.includes(market))
    const listings = this.listings.get(market) ?? new Map<string, bigint>()
    valid(!listings.has(sku))
    listings.set(sku, id)
    this.listings.set(market, listings)
    this.productsById.set(key, { id: key, name, markets: [...markets, market] })
  }

  check({ productId, market, sku }: SaleFact) {
    valid(this.listings.get(market)?.get(sku) === productId)
  }

  products() {
    return [...this.productsById.values()]
  }
}
