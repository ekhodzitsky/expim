import { readFileSync } from 'node:fs'

function sql(name: string) {
  return readFileSync(
    new URL(`../../../sql/postgres/maintenance/${name}.sql`, import.meta.url),
    'utf8',
  )
}

// SQL that reports gaps and invalid positions in operation sequences.
export const INVALID_SEQUENCES = sql('operation-sequence')
