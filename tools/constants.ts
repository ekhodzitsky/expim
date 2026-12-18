// Tracked plan filename used by the backlog guard.
export const localPlan = 'Backlog.md'

// Maximum files allowed in one source directory.
export const maxFilesPerDirectory = 20

// Directories excluded from the layout file-count limit.
export const uncheckedDirectories = new Set([
  '.git',
  'node_modules',
  'dist',
  'backlog',
  'test-results',
  'playwright-report',
  'backups',
  '.agents',
])

// Length of the random database password in bytes.
export const SECRET_BYTES = 32

// Docker executable used by the test cluster.
export const DOCKER = 'docker'

// Text encoding for cluster subprocess output.
export const ENCODING = 'utf8'

// Maximum wait for PostgreSQL to accept connections.
export const READY_TIMEOUT = 60000

// Delay between PostgreSQL readiness checks.
export const POLL_INTERVAL = 250

// PostgreSQL port inside the cluster container.
export const CONTAINER_PORT = '5432'

// Random loopback port mapped to the PostgreSQL container.
export const MAP_PORT = '127.0.0.1::5432'

// Loopback address for cluster database connections.
export const LOCAL_URL = '127.0.0.1'

// Supported scenarios of the isolated test cluster.
export const ACTION = {
  test: 'test',
  coverage: 'coverage',
  e2e: 'e2e',
  bench: 'bench',
  compare: 'compare',
} as const

// Node.js test runner arguments and file globs.
export const NODE_TEST = [
  '--test',
  '--test-concurrency=3',
  'apps/api/test/**/*.test.ts',
  'packages/contract/test/**/*.test.ts',
  'tests/unit/**/*.test.ts',
]

// Coverage runner flags and the repository thresholds.
export const COVERAGE = [
  '--experimental-test-coverage',
  '--test-coverage-exclude=packages/contract/dist/**',
  '--test-coverage-exclude=**/test/**',
  '--test-coverage-exclude=tests/**',
  '--test-coverage-exclude=**/*.test.ts',
  '--test-coverage-lines=95',
  '--test-coverage-branches=85',
  '--test-coverage-functions=85',
  ...NODE_TEST,
]

// Playwright CLI arguments for browser scenarios.
export const PLAYWRIGHT = [
  'node_modules/@playwright/test/cli.js',
  'test',
  '--config',
  'tests/playwright.config.ts',
]

// Heap limit used by benchmark Node processes.
export const HEAP = '--max-old-space-size=768'

// Entry point of the full benchmark.
export const BENCH = 'apps/api/tools/benchmark.ts'

// Entry point of the append-versus-replay comparison.
export const COMPARE = 'apps/api/tools/compare.ts'

// Human-readable failures of the cluster runner.
export const STARTUP_FAILED = 'Не удалось запустить PostgreSQL 19.'

// Error for an unknown cluster scenario name.
export const BAD_ACTION = 'Неизвестный сценарий проверки.'
