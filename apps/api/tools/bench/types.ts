import type { PoolClient } from 'pg'

import type { Database } from '../../src/postgres/database.ts'

import type { block, scenario } from './constants.ts'

export type Sample = {
  readonly size: number
  readonly products: number
}

export type Step = (typeof block)[number]

export type WriteScenario = typeof scenario.buy | typeof scenario.sell

export type ReadScenario = typeof scenario.all | typeof scenario.last

export type Fixture = {
  readonly db: Database
  readonly client: PoolClient
}

export type OpenLot = {
  id: string
  remaining: string
}

export type Summary = {
  links: number
  version: string
}

export type Last = {
  latest: string | null
}

export type Generated = {
  id: string
}

export type Plan = {
  'QUERY PLAN': string
}
