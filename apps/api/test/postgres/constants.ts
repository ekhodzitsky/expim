// Every test database carries this prefix so teardown can only drop test data.
export const TEST_PREFIX = 'expim_test_'

// Error when the test database URL was not supplied by the cluster.
export const REQUIRED = 'Run the test suite through npm test or npm run e2e.'
