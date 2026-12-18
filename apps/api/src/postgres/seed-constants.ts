import type {
  allocations,
  commands,
  expenses,
  listings,
  operations,
  products,
  receipts,
  sales,
} from './schema.ts'

// Demo products inserted into an empty ledger.
export const SEED_PRODUCTS = [
  { id: 1n, name: 'Товар А' },
  { id: 2n, name: 'Товар Б' },
] as const satisfies readonly (typeof products.$inferInsert)[]

// Marketplace SKU links for the demo products.
export const SEED_LISTINGS = [
  { id: 1n, product_id: 1n, market: 'Ozon', sku: 'OZ-A' },
  { id: 2n, product_id: 1n, market: 'WB', sku: 'WB-A' },
  { id: 3n, product_id: 2n, market: 'Ozon', sku: 'OZ-B' },
] as const satisfies readonly (typeof listings.$inferInsert)[]

// Demo commands keyed by their stable idempotency keys.
export const SEED_COMMANDS = [
  { id: 'r1', kind: 'receipt', canonical_payload: 'demo:r1', outcome: 'ok' },
  { id: 'r2', kind: 'receipt', canonical_payload: 'demo:r2', outcome: 'ok' },
  { id: 'r3', kind: 'receipt', canonical_payload: 'demo:r3', outcome: 'ok' },
  { id: 's1', kind: 'sale', canonical_payload: 'demo:s1', outcome: 'ok' },
  { id: 's2', kind: 'sale', canonical_payload: 'demo:s2', outcome: 'ok' },
  { id: 's3', kind: 'sale', canonical_payload: 'demo:s3', outcome: 'ok' },
] as const satisfies readonly (typeof commands.$inferInsert)[]

// Demo receipts and sales shared by the report and stock.
export const SEED_OPERATIONS = [
  { id: 1n, command_id: 'r1', kind: 'receipt', product_id: 1n, date: '2026-12-01', quantity: 1n },
  { id: 2n, command_id: 'r2', kind: 'receipt', product_id: 1n, date: '2026-12-03', quantity: 3n },
  { id: 3n, command_id: 'r3', kind: 'receipt', product_id: 2n, date: '2026-12-04', quantity: 5n },
  { id: 4n, command_id: 's1', kind: 'sale', product_id: 1n, date: '2026-12-05', quantity: 2n },
  { id: 5n, command_id: 's2', kind: 'sale', product_id: 1n, date: '2026-12-06', quantity: 1n },
  { id: 6n, command_id: 's3', kind: 'sale', product_id: 2n, date: '2026-12-07', quantity: 2n },
] as const satisfies readonly (typeof operations.$inferInsert)[]

// Demo purchase prices by operation.
export const SEED_RECEIPTS = [
  { operation_id: 1n, unit_cost: 80000n },
  { operation_id: 2n, unit_cost: 100000n },
  { operation_id: 3n, unit_cost: 60000n },
] as const satisfies readonly (typeof receipts.$inferInsert)[]

// Demo sale prices and listing links.
export const SEED_SALES = [
  { operation_id: 4n, listing_id: 1n, unit_price: 150000n },
  { operation_id: 5n, listing_id: 2n, unit_price: 150000n },
  { operation_id: 6n, listing_id: 3n, unit_price: 120000n },
] as const satisfies readonly (typeof sales.$inferInsert)[]

// Demo marketplace fees attached to sales.
export const SEED_EXPENSES = [
  { sale_id: 4n, kind: 'commission', amount: 30000n },
  { sale_id: 4n, kind: 'logistics', amount: 10000n },
  { sale_id: 4n, kind: 'ads', amount: 15000n },
  { sale_id: 5n, kind: 'commission', amount: 15000n },
  { sale_id: 5n, kind: 'logistics', amount: 5000n },
  { sale_id: 5n, kind: 'ads', amount: 10000n },
  { sale_id: 6n, kind: 'commission', amount: 24000n },
  { sale_id: 6n, kind: 'logistics', amount: 12000n },
  { sale_id: 6n, kind: 'ads', amount: 8000n },
] as const satisfies readonly (typeof expenses.$inferInsert)[]

// Demo FIFO allocations for the seeded sales.
export const SEED_ALLOCATIONS = [
  { sale_id: 4n, receipt_id: 1n, quantity: 1n },
  { sale_id: 4n, receipt_id: 2n, quantity: 1n },
  { sale_id: 5n, receipt_id: 2n, quantity: 1n },
  { sale_id: 6n, receipt_id: 3n, quantity: 2n },
] as const satisfies readonly (typeof allocations.$inferInsert)[]
