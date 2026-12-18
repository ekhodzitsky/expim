import {
  money,
  expense,
  totalQuantity,
  type ProductId,
  ratio,
  roundDiv,
  type Market,
  type Product,
  type Totals,
} from '@expim/contract'
import { FEE_KINDS } from '@expim/contract/constants'

import { valid } from './invariants.ts'
import { EMPTY_AMOUNTS } from './constants.ts'
import type { Amounts } from './types.ts'

function add(target: Amounts | undefined, value: Amounts) {
  valid(target)
  target.revenue += value.revenue
  target.cost += value.cost
  target.quantity += value.quantity
  for (const kind of FEE_KINDS) target[kind] += value[kind]
}

function profitOf(row: Amounts): bigint {
  const expenses = FEE_KINDS.reduce((sum, kind) => sum + row[kind], 0n)
  return row.revenue - row.cost - expenses
}

// Compute each ratio from group totals. Averaging individual margins would weight sales equally.
function totals(row: Amounts): Totals {
  const expenses = FEE_KINDS.reduce((sum, kind) => sum + row[kind], 0n)
  const profit = row.revenue - row.cost - expenses
  return {
    revenue: money(row.revenue),
    cost: money(row.cost),
    commission: expense(row.commission),
    logistics: expense(row.logistics),
    ads: expense(row.ads),
    expenses: money(expenses),
    profit: money(profit),
    marginBp: ratio(profit, row.revenue),
    expenseShareBp: ratio(expenses, row.revenue),
  }
}

// Unit metrics exist when quantity is non-zero; profit share only when total profit is positive.
function productRow(productId: ProductId, row: Amounts, totalProfit: bigint) {
  const values = totals(row)
  const profit = profitOf(row)
  return {
    ...values,
    productId,
    soldQuantity: totalQuantity(row.quantity),
    profitPerUnit: row.quantity ? money(roundDiv(profit, row.quantity)) : null,
    profitShareBp: totalProfit > 0n ? ratio(profit, totalProfit) : null,
  }
}

// Accumulates totals for the whole ledger, each product and each market from one snapshot.
export class Finances {
  private readonly all: Amounts = { ...EMPTY_AMOUNTS }
  private readonly products = new Map<ProductId, Amounts>()
  private readonly markets = new Map<Market, Amounts>()

  constructor(catalog: readonly Product[]) {
    for (const product of catalog) {
      this.products.set(product.id, { ...EMPTY_AMOUNTS })
      for (const market of product.markets) this.markets.set(market, { ...EMPTY_AMOUNTS })
    }
  }

  sale(productId: ProductId, market: Market, row: Amounts) {
    add(this.all, row)
    add(this.products.get(productId), row)
    add(this.markets.get(market), row)
    return totals(row)
  }

  summary() {
    const overall = totals(this.all)
    const profit = profitOf(this.all)
    return {
      totals: overall,
      byProduct: Array.from(this.products, ([id, row]) => productRow(id, row, profit)),
      byMarket: Array.from(this.markets, ([market, row]) => ({ market, ...totals(row) })),
    }
  }
}
