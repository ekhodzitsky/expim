import type { MiddlewareHandler } from 'hono'

import { CORS } from './server-constants.ts'

export function allowCrossOrigin(origin: string): MiddlewareHandler {
  return async (c, next) => {
    if (c.req.header(CORS.origin) !== origin) return next()
    c.header(CORS.allowOrigin, origin)
    c.header(CORS.vary, CORS.origin)
    if (c.req.method === CORS.options) {
      c.header(CORS.allowMethods, CORS.methods)
      c.header(CORS.allowHeaders, CORS.headers)
      c.header(CORS.maxAge, CORS.ageSeconds)
      return c.body(null, CORS.preflightStatus)
    }
    await next()
  }
}
