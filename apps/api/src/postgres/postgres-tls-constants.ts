// Recognised TLS modes and their literal wire values.
export const TLS = {
  on: 'verify-full',
  off: 'disable',
  system: 'system',
  postgres: 'postgres',
  direct: 'direct',
  enabled: 'true',
  disabled: 'false',
} as const

// Names of TLS-related connection URL options.
export const TLS_OPTION = {
  ssl: 'ssl',
  mode: 'sslmode',
  root: 'sslrootcert',
  cert: 'sslcert',
  key: 'sslkey',
  negotiation: 'sslnegotiation',
  compatible: 'uselibpqcompat',
} as const

// URL option names that are rejected or normalised by the TLS adapter.
export const TLS_KEYS = new Set<string>(Object.values(TLS_OPTION))

// Pattern for URL parameters that control TLS or libpq compatibility.
export const TLS_PARAMETER = /^(?:ssl|uselibpqcompat|requiressl)/i

// libpq aliases that pg 8 treats as strict certificate verification.
export const PG_STRICT_ALIASES = new Set(['require', 'prefer', 'verify-ca'])

// Values that enable SSL in boolean URL parameters.
export const SSL_ON = new Set(['true', '1'])

// Values that disable SSL in boolean URL parameters.
export const SSL_OFF = new Set(['false', '0'])

// User-facing TLS configuration failures.
export const TLS_ERROR = {
  unsupported:
    'Неподдерживаемые параметры TLS в DATABASE_URL. Укажите sslmode=verify-full или disable.',
  files: 'Проверьте доступ к файлам sslrootcert, sslcert и sslkey.',
  docker:
    'Для TLS с файлами сертификатов или локальным именем сервера используйте локальные pg_dump и pg_restore.',
} as const
