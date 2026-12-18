import { readFileSync } from 'node:fs'

import { MIN_DATE } from '@expim/contract/constants'

// Maximum allocation rows handled in one batch.
export const ALLOCATION_BATCH = 5000

// Number of lots examined by one fast-path page.
export const APPEND_LOT_PAGE = 64

// Virtual position before the earliest receipt of a product.
export const START_OF_LOTS = { id: 0n, date: MIN_DATE } as const

// Large splits use the full replay rather than extending the indexed fast path.
export const APPEND_LOT_PAGES = 4

// Find the last usable sale allocation for the append fast path.
export const APPEND_ANCHOR = readFileSync(
  new URL('../../../sql/postgres/write/append-sale-anchor.sql', import.meta.url),
  'utf8',
)

// Read receipt lots after a date/id cursor.
export const APPEND_LOTS = readFileSync(
  new URL('../../../sql/postgres/write/append-sale-lots.sql', import.meta.url),
  'utf8',
)

// Advisory lock and savepoint statements for command writes.
export const SQL = {
  keyLock: 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
  save: 'SAVEPOINT movement',
  undo: 'ROLLBACK TO SAVEPOINT movement',
  release: 'RELEASE SAVEPOINT movement',
} as const
