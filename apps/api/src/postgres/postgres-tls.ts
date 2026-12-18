import { readFileSync } from 'node:fs'
import { getCACertificates } from 'node:tls'

import type { ClientConfig } from 'pg'

import {
  PG_STRICT_ALIASES,
  SSL_OFF,
  SSL_ON,
  TLS,
  TLS_ERROR,
  TLS_KEYS,
  TLS_OPTION,
  TLS_PARAMETER,
} from './postgres-tls-constants.ts'

function parameters(url: URL): URLSearchParams {
  const options = new URLSearchParams()
  for (const [key, value] of url.searchParams) {
    if (!TLS_PARAMETER.test(key)) continue
    if (!TLS_KEYS.has(key) || !value || options.has(key)) throw new Error(TLS_ERROR.unsupported)
    options.set(key, value)
  }
  // pg reparses the connection string and lets URL options override ClientConfig.ssl.
  for (const key of options.keys()) url.searchParams.delete(key)
  return options
}

function mode(options: URLSearchParams, implicit: boolean): string {
  const ssl = options.get(TLS_OPTION.ssl)
  const explicit = options.get(TLS_OPTION.mode)
  if (!ssl) return explicit ?? process.env.PGSSLMODE ?? (implicit ? TLS.on : TLS.off)
  if (explicit) throw new Error(TLS_ERROR.unsupported)
  if (SSL_ON.has(ssl)) return TLS.on
  if (SSL_OFF.has(ssl)) return TLS.off
  throw new Error(TLS_ERROR.unsupported)
}

function negotiation(options: URLSearchParams) {
  const value = options.get(TLS_OPTION.negotiation) ?? process.env.PGSSLNEGOTIATION ?? TLS.postgres
  if (value !== TLS.postgres && value !== TLS.direct) throw new Error(TLS_ERROR.unsupported)
  return value
}

function verified(requested: string, compat: string | null): boolean {
  if (compat && compat !== TLS.enabled && compat !== TLS.disabled) {
    throw new Error(TLS_ERROR.unsupported)
  }
  if (requested === TLS.off) return false
  if (requested === TLS.on) return true
  // pg 8 treats these names as verify-full unless libpq compatibility was requested.
  if (compat !== TLS.enabled && PG_STRICT_ALIASES.has(requested)) return true
  throw new Error(TLS_ERROR.unsupported)
}

export class PostgresTls {
  private readonly url: URL
  private readonly root
  private readonly cert
  private readonly key
  private readonly negotiation
  readonly enabled: boolean

  constructor(connectionString: string) {
    try {
      this.url = new URL(connectionString)
    } catch {
      throw new Error(TLS_ERROR.unsupported)
    }
    const options = parameters(this.url)
    this.root = options.get(TLS_OPTION.root) ?? process.env.PGSSLROOTCERT
    this.cert = options.get(TLS_OPTION.cert) ?? process.env.PGSSLCERT
    this.key = options.get(TLS_OPTION.key) ?? process.env.PGSSLKEY
    this.negotiation = negotiation(options)
    this.enabled = this.verify(options)
  }

  private verify(options: URLSearchParams): boolean {
    const implicit = !!this.root || !!this.cert || !!this.key || this.negotiation === TLS.direct
    const enabled = verified(mode(options, implicit), options.get(TLS_OPTION.compatible))
    if ((!enabled && implicit) || !!this.cert !== !!this.key) throw new Error(TLS_ERROR.unsupported)
    return enabled
  }

  private credentials(): ClientConfig['ssl'] {
    if (!this.enabled) return false
    try {
      const ca =
        this.root && this.root !== TLS.system
          ? readFileSync(this.root)
          : getCACertificates(TLS.system)
      const pair =
        this.cert && this.key ? { cert: readFileSync(this.cert), key: readFileSync(this.key) } : {}
      return { rejectUnauthorized: true, ca, ...pair }
    } catch {
      throw new Error(TLS_ERROR.files)
    }
  }

  client(): ClientConfig {
    return {
      connectionString: this.url.href,
      ssl: this.credentials(),
      sslnegotiation: this.negotiation,
    }
  }

  libpq(local: boolean): NodeJS.ProcessEnv {
    if (!this.enabled) return { PGSSLMODE: TLS.off }
    const root = this.root ?? TLS.system
    if (!local && (root !== TLS.system || this.key)) throw new Error(TLS_ERROR.docker)
    return {
      PGSSLMODE: TLS.on,
      PGSSLROOTCERT: root,
      PGSSLNEGOTIATION: this.negotiation,
      ...(this.cert && this.key ? { PGSSLCERT: this.cert, PGSSLKEY: this.key } : {}),
    }
  }
}
