// Messages for invalid FIFO input that callers must prevent.
export const FIFO_ERROR = {
  quantity: 'Expected positive quantity',
  id: 'Expected positive identifier',
  order: 'Invalid ledger order',
} as const

// Reserve seed keys so a new command cannot shadow a demo operation.
export const DEMO_KEY = {
  firstReceipt: 'r1',
  secondReceipt: 'r2',
  thirdReceipt: 'r3',
  firstSale: 's1',
  secondSale: 's2',
  thirdSale: 's3',
} as const

// Seed keys reserved so user commands cannot shadow demo operations.
export const DEMO_KEYS: ReadonlySet<string> = new Set(Object.values(DEMO_KEY))

// Owner-facing messages returned with command refusals.
export const MESSAGE = {
  conflict: 'Ключ уже использован для другой операции.',
  listing: 'Товар недоступен на этой площадке.',
  product: 'Неизвестный товар.',
  shortage: (day: string, count: string): string =>
    `Недостаточно товара на ${day}. Не хватает ${count} шт.`,
} as const
