// Number of decimal digits in one kopeck.
export const KOPECK_DIGITS = 2

// Denominator for basis points: one percent is 100 basis points.
export const BASIS_POINTS = 10_000n

// Largest signed 64-bit integer accepted from the wire.
export const MAX_INT64 = '9223372036854775807'

// Regular expression for UUID identifiers accepted from the wire.
export const UUID_PATTERN = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

// Wire shape of a calendar date before validation.
export const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/

// Wire shape of a signed decimal integer.
export const INTEGER_PATTERN = /^(?:0|-?[1-9][0-9]*)$/

// Wire shape of a non-negative decimal integer.
export const UNSIGNED_PATTERN = /^(?:0|[1-9][0-9]*)$/

// Display input for rubles with up to two decimal digits.
export const RUBLES_PATTERN = /^(?<whole>0|[1-9][0-9]*)(?:[.,](?<fraction>[0-9]{1,2}))?$/

// Leading zero prefix stripped from a display amount.
export const LEADING_ZEROS = /^0+(?=[0-9])/

// Russian-locale number formatter used only for display.
export const NUMBER_FORMAT = new Intl.NumberFormat('ru-RU', { useGrouping: 'always' })

// Placeholder for a missing displayed value.
export const MISSING_VALUE = '—'

// Canonical zero string used in wire values.
export const ZERO = '0'

// Zero fractional part padded to kopeck precision.
export const ZERO_FRACTION = ZERO.repeat(KOPECK_DIGITS)

// ASCII minus used in serialized amounts.
export const WIRE_MINUS = '-'

// Typography minus used in the interface.
export const DISPLAY_MINUS = '−'
