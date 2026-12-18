import { Hono } from 'hono'
import { API_PREFIX, ERROR, HEADER, NO_STORE, STATUS } from '@expim/contract/constants'

import { HttpApp } from './http-app.ts'
import { httpErrorResponse } from './http-error.ts'
import { registerLedgerRoutes } from './ledger-routes.ts'
import { allowCrossOrigin } from './cors.ts'
import { MESSAGE, WEB_ORIGIN } from './server-constants.ts'
import type { AppOptions, Ledger } from './server-types.ts'
import { registerStatic } from './static-files.ts'

export async function createApp(ledger: Ledger, options: AppOptions = {}): Promise<HttpApp> {
  const { root, allowedOrigin = WEB_ORIGIN } = options
  const app = new Hono()

  app.use(`${API_PREFIX}/*`, async (c, next) => {
    c.header(HEADER.cacheControl, NO_STORE)
    await next()
  })

  if (allowedOrigin) app.use('*', allowCrossOrigin(allowedOrigin))

  app.onError((error) => httpErrorResponse(error))
  app.notFound((c) => {
    c.header(HEADER.cacheControl, NO_STORE)
    return c.json({ code: ERROR.notFound, message: MESSAGE.notFound }, STATUS.notFound)
  })

  registerLedgerRoutes(app, ledger)
  registerStatic(app, root)
  return new HttpApp(app)
}
