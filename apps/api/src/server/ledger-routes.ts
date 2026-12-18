import type { Hono, Context } from 'hono'
import type { Result } from '@expim/contract/types'
import { STATUS, ERROR_STATUS, API, KIND } from '@expim/contract/constants'

import type { Refused } from '../domain/types.ts'

import type { Ledger } from './server-types.ts'
import { RequestReader } from './request-reader.ts'

function refusalStatus(code: Refused['error']['code']) {
  return ERROR_STATUS[code]
}

async function report(ledger: Ledger, c: Context): Promise<Response> {
  const period = new RequestReader(c.req.raw).period()
  return c.json(await ledger.report(period))
}

async function submit(ledger: Ledger, c: Context, kind: Result['kind']): Promise<Response> {
  const { key, input } = await new RequestReader(c.req.raw).command(ledger.id)
  const saved = await ledger.record(key, { kind, input })
  if (!saved.ok) return c.json(saved.error, refusalStatus(saved.error.code))
  return c.json(saved.result, saved.replayed ? STATUS.ok : STATUS.created)
}

export function registerLedgerRoutes(app: Hono, ledger: Ledger): void {
  app.get(API.report, (c) => report(ledger, c))
  app.post(API.receipts, (c) => submit(ledger, c, KIND.receipt))
  app.post(API.sales, (c) => submit(ledger, c, KIND.sale))
}
