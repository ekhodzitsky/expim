import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { HEADER } from '@expim/contract/constants'

// Keep the HTTP listener and the development proxy on the same loopback host.
export const HOST = '127.0.0.1'

// Port used when PORT is not configured.
export const DEFAULT_PORT = 3000

// Largest valid TCP port.
export const MAX_PORT = 65535

// Loopback origin used by the local UI and development proxy.
export const LOCAL_ORIGIN = `http://${HOST}`

// Time allowed to read one HTTP request.
export const REQUEST_TIMEOUT_MS = 15000

// Idle socket timeout for one HTTP connection.
export const CONNECTION_TIMEOUT_MS = 45000

// URL path of the single-page web application.
export const SITE_ROOT = '/'

// Directory containing the built web client.
export const STATIC_ROOT = process.env.EXPIM_STATIC_ROOT
  ? resolve(process.env.EXPIM_STATIC_ROOT)
  : fileURLToPath(new URL('../../../web/dist/browser/', import.meta.url))

// Single HTML entry served for the client.
export const STATIC_INDEX = 'index.html'

// Only subdirectory exposed from the web build.
export const ASSET_DIRECTORY = 'assets'

// URL prefix of the exposed asset directory.
export const ASSETS = `/${ASSET_DIRECTORY}/`

// Cross-origin origin allowed to call the API.
export const WEB_ORIGIN = process.env.EXPIM_WEB_ORIGIN

// Allowed cross-origin methods, headers and preflight settings.
export const CORS = {
  origin: 'Origin',
  options: 'OPTIONS',
  allowOrigin: 'Access-Control-Allow-Origin',
  allowMethods: 'Access-Control-Allow-Methods',
  allowHeaders: 'Access-Control-Allow-Headers',
  maxAge: 'Access-Control-Max-Age',
  vary: 'Vary',
  methods: 'GET, POST, OPTIONS',
  headers: `${HEADER.contentType}, ${HEADER.key}, ${HEADER.database}`,
  ageSeconds: '600',
  preflightStatus: 204,
} as const

// Text decoding used for request bodies.
export const UTF8 = 'utf-8'

// Request body cap in kibibytes before converting to bytes.
const BODY_LIMIT_KIB = 16

// Bytes in one kibibyte.
const BYTES_PER_KIB = 1024

// Maximum request body size in bytes.
export const BODY_LIMIT = BODY_LIMIT_KIB * BYTES_PER_KIB

// User-facing HTTP error messages.
export const MESSAGE = {
  port: 'PORT должен быть целым числом от 0 до 65535. Для прокси требуется ненулевой порт.',
  tooLarge: `Размер запроса превышает ${BODY_LIMIT_KIB} КиБ.`,
  duplicateDate: 'Параметр даты указан дважды.',
  refresh: 'Обновите отчёт перед отправкой операции.',
  mismatch: 'База изменилась. Операция не записана.',
  json: 'Ожидается JSON.',
  key: 'Нужен уникальный ключ операции.',
  invalidJson: 'Некорректный JSON.',
  internal: 'Не удалось обработать запрос.',
  notFound: 'Страница не найдена.',
} as const

// Signals that trigger graceful shutdown.
export const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const

// Time to wait for in-flight requests before closing sockets.
export const SHUTDOWN_GRACE_MS = 3000

// Hard bound for shutdown cleanup before process exit.
export const SHUTDOWN_DEADLINE_MS = 20000

// Event name used for sanitized failure logs.
export const FAILURE_EVENT = 'expim.failure'

// How far error classification follows nested causes.
export const MAX_FAILURE_DEPTH = 4

// Stable startup stage names written to failure logs.
export const STAGE = {
  configuration: 'configuration',
  storage: 'storage_start',
  app: 'app_start',
  listen: 'http_listen',
  request: 'http_request',
  shutdown: 'shutdown',
} as const

// Safe diagnostic labels for startup and request failures.
export const FAILURE_REASON = {
  unknown: 'unexpected_error',
  invalidPort: 'invalid_port',
  portBusy: 'port_in_use',
  refused: 'connection_refused',
  authentication: 'database_authentication',
  missingDatabase: 'database_missing',
  storageSchema: 'storage_schema',
  storageConstraint: 'storage_constraint',
  storageStopped: 'storage_stopped',
  deadline: 'shutdown_deadline',
} as const

// Map system and PostgreSQL error codes to labels that are safe to log.
export const SYSTEM_FAILURES = new Map([
  ['EADDRINUSE', FAILURE_REASON.portBusy],
  ['ECONNREFUSED', FAILURE_REASON.refused],

  ['28P01', FAILURE_REASON.authentication],
  ['3D000', FAILURE_REASON.missingDatabase],
  ['42P01', FAILURE_REASON.storageSchema],
  ['42703', FAILURE_REASON.storageSchema],
  ['23503', FAILURE_REASON.storageConstraint],
  ['23505', FAILURE_REASON.storageConstraint],
  ['23514', FAILURE_REASON.storageConstraint],
  ['57P01', FAILURE_REASON.storageStopped],
])
