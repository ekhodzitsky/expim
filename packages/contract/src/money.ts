import { Fault } from './fault.ts'
import {
  FIELD,
  ZERO,
  WIRE_MINUS,
  DISPLAY_MINUS,
  STATUS,
  ERROR,
  MESSAGE,
  RUBLES_PATTERN,
  KOPECK_DIGITS,
  LEADING_ZEROS,
  NUMBER_FORMAT,
  MISSING_VALUE,
  ZERO_FRACTION,
  BASIS_POINTS,
} from './constants.ts'
import type { BasisPoints, Money } from './types.ts'
import { basisPoints, checkRange, money } from './units.ts'

// Parse UI ruble text into integer kopecks without passing through floating point.
export function parseRubles(input: string): Money {
  const groups = RUBLES_PATTERN.exec(input)?.groups
  if (!groups?.whole)
    throw new Fault(STATUS.unprocessableEntity, {
      code: ERROR.invalidField,
      message: MESSAGE.invalidRubles,
    })
  const digits = `${groups.whole}${(groups.fraction ?? '').padEnd(KOPECK_DIGITS, ZERO)}`.replace(
    LEADING_ZEROS,
    '',
  )
  return money(checkRange(digits, FIELD.amount))
}

// Integer division rounded half away from zero; the denominator must be positive.
export function roundDiv(n: bigint, d: bigint): bigint {
  if (d <= 0n) throw new RangeError(MESSAGE.denominator)
  const absolute = n < 0n ? -n : n
  // For a positive denominator this gives floor(d / 2) without a Number conversion.
  const half = d >> 1n
  // Round the magnitude first so negative ties also move away from zero.
  const rounded = (absolute + half) / d
  return n < 0n ? -rounded : rounded
}

// A zero denominator yields null so the response has no meaningless percentage.
export function ratio(n: bigint, d: bigint): BasisPoints | null {
  return d > 0n ? basisPoints(roundDiv(n * BASIS_POINTS, d)) : null
}

// Display grouping and comma only affect the view; stored values stay integer strings.
function decimal(value: string, fixed: boolean): string {
  const sign = value.startsWith(WIRE_MINUS) ? DISPLAY_MINUS : ''
  const digits = value.replace(/^-/, '').padStart(KOPECK_DIGITS + 1, ZERO)
  const fraction = digits.slice(-KOPECK_DIGITS)
  const integer = NUMBER_FORMAT.format(BigInt(digits.slice(0, -KOPECK_DIGITS)))
  const suffix = fixed || fraction !== ZERO_FRACTION ? `,${fraction}` : ''
  return `${sign}${integer}${suffix}`
}

export function formatMoney(value: Money | null): string {
  return value === null ? MISSING_VALUE : `${decimal(value, false)} ₽`
}

export function formatBp(value: BasisPoints | null): string {
  return value === null ? MISSING_VALUE : `${decimal(value, true)} %`
}
