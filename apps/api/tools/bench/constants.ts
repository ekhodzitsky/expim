import { KIND, MARKET, ZERO } from '@expim/contract/constants'
import { parseReceipt, parseSale } from '@expim/contract'
import { fileURLToPath } from 'node:url'

// Deterministic seed for generated benchmark histories.
export const seed = 42

// Ledger sizes allowed by the benchmark CLI.
export const sampleSizes = [1_000, 10_000, 100_000]

// Product counts allowed by the benchmark CLI.
export const productCounts = [1, 100]

// Measured repetitions after the warm-up run.
export const trials = 5

// Pairs reported by the snapshot-versus-append comparison.
export const comparisonPairs = 6

// Wire validation repetitions in the validation benchmark.
export const validationPairs = 500

// Hash algorithm used for the source fingerprint.
export const hashAlgorithm = 'sha256'

// Source directories included in the benchmark fingerprint.
export const fingerprintDirectories = [
  fileURLToPath(new URL('../../src/', import.meta.url)),
  fileURLToPath(new URL('../../sql/', import.meta.url)),
  fileURLToPath(new URL('.', import.meta.url)),
  fileURLToPath(new URL('../../../web/dist/', import.meta.url)),
]

// First calendar year in generated movements.
export const firstYear = 2020

// Unbounded period used by benchmark queries.
export const all = { from: null, to: null }

// Names of the write and read benchmark scenarios.
export const scenario = { all: 'all', last: 'last', buy: 'buy', sell: 'sell' } as const

// Unit purchase price used by generated receipts.
export const unitCost = 1000n

// Unit sale price used by generated sales.
export const unitPrice = 1500n

// Commission per sale in a benchmark block.
export const commission = 50n

// Units sold in one generated five-operation block.
export const unitsSoldPerBlock = 3n

// Buy four and sell three. The first sale spans two lots.
export const block = [
  { kind: KIND.receipt, quantity: 1, price: unitCost },
  { kind: KIND.receipt, quantity: 1, price: unitCost },
  { kind: KIND.receipt, quantity: 2, price: unitCost },
  { kind: KIND.sale, quantity: 2, price: unitPrice, commission },
  { kind: KIND.sale, quantity: 1, price: unitPrice, commission: 0n },
] as const

// Idempotency key for the benchmark command.
export const commandKey = 'new'

// Validated sale written by the write benchmark.
export const sale = parseSale({
  date: '2099-12-31',
  productId: '1',
  quantity: '1',
  market: MARKET.ozon,
  unitPrice: String(unitPrice),
  commission: ZERO,
  logistics: ZERO,
  ads: ZERO,
})

// Validated receipt written by the write benchmark.
export const receipt = parseReceipt({
  date: '2019-12-31',
  productId: '1',
  quantity: '1',
  unitCost: String(unitCost),
})

// Receipt used by the tie-order edge case.
export const tiedReceipt = parseReceipt({
  date: '2026-12-06',
  quantity: '2',
  productId: '1',
  unitCost: '123',
})

// Quantity that exceeds stock in the edge case.
export const shortageQuantity = 2n

// Quantity remaining after the tied receipt.
export const remainingQuantity = 3n

// Expected FIFO cost of the tied sale, in kopecks.
export const tiedSaleCost = '100000'

// Expected FIFO cost after the tied receipt, in kopecks.
export const remainingCost = '100246'

// CLI flag that skips only browser measurement, leaving server timings available.
export const noUiFlag = '--no-ui'

// Executable name of the browser automation CLI.
export const browserCli = 'agent-browser'

// Maximum time for one browser command.
export const browserTimeoutMs = 45_000

// Maximum wait for the benchmark API startup.
export const startupTimeoutMs = 30_000

// Selector for the efficiency table rows.
export const rowSelector = 'table[aria-label="Эффективность"] tbody tr'

// Selector set when the report has rendered.
export const readySelector = 'html[data-ready-ms]'

// Path to the API entry point used by the benchmark.
export const serverEntry = fileURLToPath(new URL('../../src/main.ts', import.meta.url))

// Period of the synthetic receipt and sale pattern.
export const orderCycle = 2

// Indentation used in comparison JSON output.
export const jsonIndent = 2

// Command key for the tie-order edge case.
export const tiedKey = 'tied'

// Path to the benchmark entry point.
export const benchEntry = fileURLToPath(new URL('../benchmark.ts', import.meta.url))

// Encoding of the benchmark source fingerprint.
export const digestEncoding = 'hex'

// Temporary directory prefix for benchmark artifacts.
export const benchPrefix = 'expim-bench-'

// Prefix of isolated browser sessions.
export const browserSessionPrefix = 'expim-perf-'

// Script that reads the measured render time from the DOM.
export const navigationTime = 'Number(document.documentElement.dataset.readyMs)'

// Script that counts rendered efficiency rows.
export const rowCount = `document.querySelectorAll(${JSON.stringify(rowSelector)}).length`

// Number of movements inserted in one database batch.
export const batchSize = 5000

// Description of what comparison timings include.
export const comparisonScope = 'statement timings excluding transaction control'

// File name of the init script injected into the browser.
export const browserScript = 'observe.js'
