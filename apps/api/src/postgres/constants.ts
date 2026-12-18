// Possible recorded outcomes of a command.
export const OUTCOME = { ok: 'ok', refused: 'refused' } as const

// Supported major version of PostgreSQL.
export const PG_MAJOR = 19

// PostgreSQL image used by tests and local Compose.
export const PG_IMAGE = 'postgres:19.0'

// Owner-facing storage failures and connection hints.
export const MESSAGE = {
  busy: 'База занята. Повторите отправку позже.',
  integrity: 'Нарушена целостность данных. Нужна сверка.',
  connection: 'Укажите DATABASE_URL для PostgreSQL 19.',
  version: 'Требуется PostgreSQL 19.',
  commit: 'PostgreSQL не подтвердил фиксацию транзакции.',
  unavailable: 'Не удалось подключиться к базе EXPIM.',
} as const

// Time PostgreSQL may wait for a connection.
export const CONNECTION_TIMEOUT_MS = 5000

// Hard deadline for one HTTP database request, below the socket timeout.
export const HTTP_CONNECTION_DEADLINE_MS = 13000

// Transaction control and lock statements; one place owns their ordering.
export const SQL = {
  begin: 'BEGIN ISOLATION LEVEL READ COMMITTED',
  snapshot: 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
  commit: 'COMMIT',
  rollback: 'ROLLBACK',
  settings:
    "SET LOCAL search_path TO expim, pg_catalog; SET LOCAL DateStyle TO 'ISO, YMD'; SET LOCAL lock_timeout TO '2s'; SET LOCAL statement_timeout TO '30s'",
  requestSetup: "SET transaction_timeout TO '12s'",
  requestSettings: "SET LOCAL statement_timeout TO '10s'",
  requestReset: 'RESET transaction_timeout',
  version: 'SHOW server_version_num',
  exportSnapshot: 'SELECT pg_export_snapshot() AS snapshot',
  bootstrap: "SELECT pg_advisory_xact_lock(hashtextextended('expim.bootstrap', 0))",
  schema: 'CREATE SCHEMA IF NOT EXISTS expim',
  identity: 'SELECT uuid FROM ledger_identity WHERE singleton=1 FOR SHARE',
  identitySnapshot: 'SELECT uuid FROM ledger_identity WHERE singleton=1',
  // Match restore activation's table order while permitting writers to pin the UUID.
  maintenance:
    'LOCK TABLE ledger_identity IN SHARE ROW EXCLUSIVE MODE; LOCK TABLE products IN EXCLUSIVE MODE; LOCK TABLE listings, commands, operations, receipts, sales, expenses, allocations IN SHARE ROW EXCLUSIVE MODE',
} as const

// Scale factor used by database numeric comparisons.
export const VERSION_SCALE = 10000

// SQLSTATE codes that make a failed transaction safe to retry.
export const RETRY_CODES = new Set(['55P03', '40P01', '40001', '57014', '25P04'])
