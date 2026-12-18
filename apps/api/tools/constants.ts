// Name of the local environment file loaded by development commands.
export const LOCAL_ENV = '.env'

// Permissions for the local environment file.
export const ENV_MODE = 0o600

// Random bytes used for the Compose database password.
export const SECRET_BYTES = 32

// Docker executable used for local database commands.
export const DOCKER = 'docker'

// Text encoding for subprocess and SQL output.
export const ENCODING = 'utf8'

// Database owned by the local Compose project.
export const PROJECT_DB = 'expim'

// Loopback host for local database connections.
export const LOCAL_URL = '127.0.0.1'

// Time allowed to check the local database connection.
export const LOCAL_DB_CONNECTION_TIMEOUT_MS = 5000

// Compose command that stops the local database.
export const LOCAL_DOWN = 'down'

// Message when DATABASE_URL targets another host, port or database.
export const LOCAL_DB_MISMATCH =
  'DATABASE_URL должен указывать на локальные хост, порт и базу EXPIM из настроек Compose.'

// Message when the local database connection cannot be verified.
export const LOCAL_DB_UNAVAILABLE =
  'Не удалось проверить локальное подключение EXPIM к PostgreSQL. Сверьте DATABASE_URL и пароль существующего тома.'

// Placeholder password used only to inspect the Compose port.
export const COMPOSE_PROBE_PASSWORD = 'port-probe-only'
