import { readFileSync } from 'node:fs'

function sql(file: string): string {
  return readFileSync(new URL(`../../../sql/${file}.sql`, import.meta.url), 'utf8')
}

// Files loaded from disk once; their order is the DDL dependency order.
const DDL_FILES = ['tables', 'views', 'functions', 'triggers'] as const

// Schema DDL always applied only to an empty ledger.
export const DDL = DDL_FILES.map((file: string): string => sql(`postgres/schema/${file}`)).join(
  '\n',
)

// Query that hashes every schema object to detect drift.
export const SIGNATURE = sql('postgres/maintenance/signature')

// Repair operation sequence positions after seeding.
export const RESET_SEQUENCES = sql('postgres/maintenance/reset-sequences')

// Schema marker stored in the comment of the schema layout.
export const VERSION = 'EXPIM PostgreSQL 0.1.0'

// Error for a schema marker or signature that does not match.
export const UNSUPPORTED = 'Unsupported EXPIM database schema'

// Error when an import targets a ledger with existing data.
export const ALREADY_INITIALIZED = 'Import requires an empty EXPIM schema'

// Query that returns the schema marker and emptiness.
export const INSPECT = `
SELECT obj_description(n.oid, 'pg_namespace') AS marker,
  NOT EXISTS (
    SELECT 1 FROM pg_depend
    WHERE refclassid='pg_namespace'::regclass AND refobjid=n.oid
  ) AS empty
FROM pg_namespace n WHERE n.nspname='expim' AND current_schema()=n.nspname`

// Read the singleton ledger UUID for maintenance checks.
export const CHECK_IDENTITY =
  'SELECT uuid FROM expim.ledger_identity WHERE singleton=1 AND uuid IS NOT NULL'

// Lock the identity row before rotating its UUID.
export const LOCK_IDENTITY = 'LOCK TABLE expim.ledger_identity IN EXCLUSIVE MODE'

// Rotate the UUID only while it matches the restored snapshot.
export const ROTATE_IDENTITY =
  'UPDATE expim.ledger_identity SET uuid = pg_catalog.gen_random_uuid() WHERE singleton=1 AND uuid=$1 RETURNING uuid'

// Shape of a SHA-256 hex digest stored in the schema comment.
export const SHA256 = /^[a-f0-9]{64}$/
