import { DEFAULT_PORT, MAX_PORT } from './server-constants.ts'
import { InvalidPortError } from './invalid-port-error.ts'

export function parsePort(value: string | undefined, allowEphemeral = true): number {
  if (value === undefined) return DEFAULT_PORT
  if (!/^\d+$/.test(value)) throw new InvalidPortError()
  const port = Number(value)
  if (port < (allowEphemeral ? 0 : 1) || port > MAX_PORT) throw new InvalidPortError()
  return port
}
