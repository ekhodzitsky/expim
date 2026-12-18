import { PG_MAJOR } from '../src/postgres/constants.ts'

// Operations accepted by the maintenance CLI.
export const ACTION = {
  verify: 'verify',
  backup: 'backup',
  rebuild: 'rebuild',
  activateRestored: 'activate-restored',
} as const

// Directory holding private database snapshots.
export const DIRECTORY = 'backups'

// Permissions for the snapshot directory.
export const DIR_MODE = 0o700

// Permissions for snapshot files.
export const FILE_MODE = 0o600

// Usage message printed when the maintenance CLI is misused.
export const USAGE =
  'Использование: node tools/db.ts verify|backup|rebuild|activate-restored <UUID снимка>'

// Fallback maintenance error for an unrecognised failure.
export const FAILURE =
  'Не удалось выполнить обслуживание. Проверьте подключение и целостность базы.'

// Error for creating or checking an archive.
export const DUMP_ERROR = `Не удалось создать или проверить резервную копию. Проверьте доступ и утилиты PostgreSQL ${PG_MAJOR}.`

// Error when an archive operation exceeds its timeout.
export const ARCHIVE_TIMEOUT = 'Истекло время создания или проверки резервной копии.'

// Error for an invalid archive timeout setting.
export const ARCHIVE_TIMEOUT_CONFIG =
  'EXPIM_ARCHIVE_TIMEOUT_MS должен быть целым числом от 1 до 2147483647.'

// Default timeout for creating or checking an archive.
export const ARCHIVE_TIMEOUT_MS = 300_000

// Largest accepted archive timeout in milliseconds.
export const MAX_ARCHIVE_TIMEOUT_MS = 2_147_483_647

// Time allowed to check the database connection.
export const PROBE_TIMEOUT_MS = 5_000

// Milliseconds per second for timeout settings.
export const MS_PER_SECOND = 1_000

// Signal used after the graceful shutdown deadline.
export const FORCE_KILL = 'SIGKILL'

// Node error code reported when a spawned archive tool is stopped by its timeout.
export const TIMEOUT_CODE = 'ETIMEDOUT'

// PostgreSQL executable used to create an archive.
export const DUMP = 'pg_dump'

// Executable for restoring a PostgreSQL archive.
export const RESTORE = 'pg_restore'

// A queued DDL request can block pg_dump behind the exporting transaction's table locks.
export const DUMP_ARGS = [
  '--no-password',
  '-Fc',
  '--schema=expim',
  '--strict-names',
  '--lock-wait-timeout=2s',
]

// Arguments that load only the ledger UUID from a snapshot.
export const ID_ARGS = ['--data-only', '--table=ledger_identity', '--file=-']

// Expected text line containing the snapshot UUID.
export const ID_LINE = /^1\t([a-f0-9-]+)$/m

// Child-process stdio mode used for streaming output.
export const PIPE = 'pipe'

// Child-process stdio mode for unused streams.
export const IGNORE = 'ignore'

// Loopback host used by local maintenance connections.
export const LOCAL = '127.0.0.1'

// All host names that identify the loopback interface.
export const LOOPBACK = new Set([LOCAL, 'localhost', '::1'])

// Host name used by a local browser to reach the container.
export const DESKTOP_HOST = 'host.docker.internal'

// Pattern for a valid Docker container name.
export const CONTAINER = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/

// PostgreSQL port used when no port is configured.
export const DEFAULT_PORT = '5432'

// Docker executable name for local database commands.
export const DOCKER = 'docker'

// Operating-system name used for permission checks.
export const LINUX = 'linux'

// Pattern matching the required PostgreSQL version output.
export const VERSION = new RegExp(`PostgreSQL\\) ${PG_MAJOR}\\.`)

// Value that disables GSSAPI TLS negotiation.
export const GSS_DISABLED = 'disable'
