import { STATUS } from './http-constants.ts'

export * from './domain-constants.ts'
export * from './numeric-constants.ts'
export * from './http-constants.ts'

// Wire error codes shared by the server and clients.
export const ERROR = {
  invalidField: 'invalid_field',
  invalidRequest: 'invalid_request',
  outOfRange: 'out_of_range',
  tooLarge: 'too_large',
  databaseMismatch: 'database_mismatch',
  unsupportedType: 'unsupported_type',
  internal: 'internal_error',
  notFound: 'not_found',
  integrity: 'integrity_error',
  busy: 'busy',
  insufficientStock: 'insufficient_stock',
  keyConflict: 'key_conflict',
  unknownListing: 'unknown_listing',
} as const

// The single server and client mapping from an error code to its HTTP status.
export const ERROR_STATUS = {
  [ERROR.invalidField]: STATUS.unprocessableEntity,
  [ERROR.invalidRequest]: STATUS.badRequest,
  [ERROR.outOfRange]: STATUS.unprocessableEntity,
  [ERROR.tooLarge]: STATUS.tooLarge,
  [ERROR.databaseMismatch]: STATUS.conflict,
  [ERROR.unsupportedType]: STATUS.unsupportedType,
  [ERROR.internal]: STATUS.internalError,
  [ERROR.notFound]: STATUS.notFound,
  [ERROR.integrity]: STATUS.internalError,
  [ERROR.busy]: STATUS.serviceUnavailable,
  [ERROR.insufficientStock]: STATUS.conflict,
  [ERROR.keyConflict]: STATUS.conflict,
  [ERROR.unknownListing]: STATUS.unprocessableEntity,
} as const satisfies Record<(typeof ERROR)[keyof typeof ERROR], number>

// Refusals are the only errors the web client may classify as final.
export const REFUSAL_ERRORS = [
  ERROR.invalidField,
  ERROR.invalidRequest,
  ERROR.outOfRange,
  ERROR.tooLarge,
  ERROR.databaseMismatch,
  ERROR.unsupportedType,
  ERROR.insufficientStock,
  ERROR.keyConflict,
  ERROR.unknownListing,
] as const

// Short decoder messages for malformed values.
export const MESSAGE = {
  invalidField: 'Проверьте значение поля',
  invalidRequest: 'Проверьте формат запроса',
  outOfRange: 'Значение превышает допустимый предел',
  invalidRubles: 'Укажите сумму в рублях, не более двух знаков после запятой',
  denominator: 'Требуется положительный знаменатель',
} as const
