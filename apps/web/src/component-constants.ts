import { FIELD } from '@expim/contract/constants'

// Number of rows shown on one report page.
export const PAGE_SIZE = 50

// Multiplier that turns a fraction into percent for progress bars.
export const PERCENT_SCALE = 100

// Minimum expense value that keeps small bars visible.
export const MIN_BAR_SCALE = 1

// Locale that formats ISO dates in the UI.
export const ISO_DATE_LOCALE = 'sv-SE'

// HTML input pattern for a positive integer.
export const QUANTITY_PATTERN = '[1-9][0-9]*'

// Selector for the first invalid form field.
export const INVALID_FIELD_SELECTOR = '[aria-invalid=true]'

// Selector for the element that receives dialog focus back.
export const DIALOG_FOCUS_FALLBACK_SELECTOR = '[data-dialog-focus-fallback]'

// Element id of the operation-entry error message.
export const ENTRY_ERROR_ID = 'entry-error'

// Element id of the period-bounds error message.
export const BOUNDS_ERROR_ID = 'bounds'

// Kinds of drill-down rows in the efficiency tables.
export const DETAIL = {
  group: 'group',
  expenses: 'expenses',
  profit: 'profit',
  stock: 'stock',
} as const

// Visible labels for each drill-down detail kind.
export const DETAIL_LABELS = {
  profit: 'Прибыль от продаж',
  expenses: 'Расходы',
  stock: 'Остатки',
  group: 'Эффективность',
} as const

// Column headers for the product efficiency table.
export const PRODUCT_LABELS = [
  'Товар',
  'Продано, шт.',
  'Выручка',
  'Прибыль',
  'Маржа',
  'Прибыль/шт.',
  'Доля прибыли',
  'Расходы',
] as const

// Column headers for the marketplace efficiency table.
export const MARKET_LABELS = [
  'Площадка',
  'Выручка',
  'Себестоимость',
  'Расходы',
  'Прибыль',
  'Маржа',
] as const

// Fee fields in presentation order, shared by forms and tables.
export const FEES = [
  { field: FIELD.commission, input: 'Комиссия', label: 'Комиссии' },
  { field: FIELD.logistics, input: 'Логистика', label: 'Логистика' },
  { field: FIELD.ads, input: 'Реклама', label: 'Реклама' },
] as const

// Segments and colours of the stacked profit chart.
export const PROFIT_GROUPS = [
  ['cost', 'Себестоимость', '#587482'],
  ['expenses', 'Расходы', '#f1b666'],
  ['profit', 'Прибыль', '#078c7d'],
] as const
