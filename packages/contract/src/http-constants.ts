// HTTP method of the command endpoints.
export const POST = 'POST'

// Client URL path segments for the two command kinds.
export const PATH = { sales: 'sales', receipts: 'receipts' } as const

// Prefix of all JSON API routes.
export const API_PREFIX = '/api'

// Full API paths for commands and the report.
export const API = {
  sales: `${API_PREFIX}/${PATH.sales}`,
  receipts: `${API_PREFIX}/${PATH.receipts}`,
  report: `${API_PREFIX}/report`,
} as const

// Request and response header names used by both applications.
export const HEADER = {
  database: 'X-Database-Id',
  key: 'Idempotency-Key',
  contentType: 'Content-Type',
  cacheControl: 'Cache-Control',
} as const

// Cache-Control value for dynamic responses.
export const NO_STORE = 'no-store'

// Media type of JSON request and response bodies.
export const JSON_MIME = 'application/json'

// HTTP statuses shared by the server and the response classifier.
export const STATUS = {
  ok: 200,
  created: 201,
  badRequest: 400,
  notFound: 404,
  conflict: 409,
  tooLarge: 413,
  unsupportedType: 415,
  unprocessableEntity: 422,
  internalError: 500,
  serviceUnavailable: 503,
} as const
