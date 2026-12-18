import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

import { getRequestListener } from '@hono/node-server'
import type { Hono } from 'hono'

import { CONNECTION_TIMEOUT_MS, REQUEST_TIMEOUT_MS, SHUTDOWN_GRACE_MS } from './server-constants.ts'

// Owns the Node listener and the lifecycle hidden behind the Hono application.
export class HttpApp {
  private readonly app: Hono
  private server: Server | undefined
  private closing: Promise<void> | undefined

  constructor(app: Hono) {
    this.app = app
  }

  // Bind with a temporary error listener; a failed bind leaves this instance not listening.
  async listen(port: number, host: string): Promise<void> {
    if (this.server) throw new Error('The server is already listening')
    const listener = getRequestListener(this.app.fetch)
    const server = createServer((request: IncomingMessage, response: ServerResponse): void => {
      void listener(request, response)
    })
    server.requestTimeout = REQUEST_TIMEOUT_MS
    server.setTimeout(CONNECTION_TIMEOUT_MS)
    try {
      await new Promise<void>((resolve, reject) => {
        const ready = (): void => {
          server.off('error', failed)
          resolve()
        }
        const failed = (error: Error): void => {
          server.off('listening', ready)
          reject(error)
        }
        server.once('listening', ready)
        server.once('error', failed)
        server.listen(port, host)
      })
    } catch (error) {
      server.close()
      throw error
    }
    this.server = server
  }

  async getUrl(): Promise<string> {
    const address = this.server?.address()
    if (!address || typeof address === 'string') throw new Error('The server is not listening')
    const host = address.address.includes(':') ? `[${address.address}]` : address.address
    return `http://${host}:${address.port}`
  }

  // Stop accepting idle connections immediately; active requests get a bounded grace period.
  close(): Promise<void> {
    if (this.closing) return this.closing
    const server = this.server
    if (!server) return Promise.resolve()
    this.server = undefined
    this.closing = new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => server.closeAllConnections(), SHUTDOWN_GRACE_MS)
      server.close((error?: Error) => {
        clearTimeout(deadline)
        if (error) reject(error)
        else resolve()
      })
      server.closeIdleConnections()
    }).finally(() => {
      this.closing = undefined
    })
    return this.closing
  }
}
