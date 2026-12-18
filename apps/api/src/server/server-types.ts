import type { Period, Report } from '@expim/contract/types'

import type { Incoming, WriteResult } from '../domain/types.ts'

import type { STAGE } from './server-constants.ts'

export type StartupStage = (typeof STAGE)[keyof typeof STAGE]

export type AppOptions = {
  readonly root?: string | undefined
  readonly allowedOrigin?: string | undefined
}

// HTTP handlers cannot administer the database or read its connection string.
export interface Ledger {
  readonly id: string
  report(period: Period): Promise<Report>
  record(key: string, command: Incoming): Promise<WriteResult>
}
