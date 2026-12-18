import { Fault, parseReceipt, parseSale } from '@expim/contract'
import { KIND, ERROR, MESSAGE as INPUT_MESSAGE } from '@expim/contract/constants'

import { DEMO_KEYS } from './constants.ts'
import type { Command, Incoming, Request, ValidationRefusal } from './types.ts'

export class CommandInput {
  private constructor() {}

  // Sorting makes retries insensitive to JSON field order. Commands only contain scalar fields.
  static canonicalPayload(input: Command['input']): string {
    return JSON.stringify(input, Object.keys(input).sort())
  }

  private static parse({ kind, input }: Incoming): Command {
    switch (kind) {
      case KIND.sale:
        return { kind, input: parseSale(input) }
      case KIND.receipt:
        return { kind, input: parseReceipt(input) }
    }
    return kind satisfies never
  }

  private static validKey(key: unknown): key is string {
    return typeof key === 'string' && key.length > 0 && !DEMO_KEYS.has(key)
  }

  private static validKind(kind: unknown): boolean {
    return kind === KIND.receipt || kind === KIND.sale
  }

  // The brand records both invariants CommandWriter and CommandReplay rely on.
  private static prepared(
    candidate: Command & { readonly key: string; readonly payload: string },
  ): candidate is Request {
    return (
      CommandInput.validKey(candidate.key) &&
      candidate.payload === CommandInput.canonicalPayload(candidate.input)
    )
  }

  private static invalidRequest(): ValidationRefusal {
    return {
      ok: false,
      error: { code: ERROR.invalidRequest, message: INPUT_MESSAGE.invalidRequest },
    }
  }

  private static decode(raw: Incoming): Command | ValidationRefusal {
    try {
      return CommandInput.parse(raw)
    } catch (error) {
      if (!(error instanceof Fault)) throw error
      const { code, message, field } = error.error
      if (
        code !== ERROR.invalidField &&
        code !== ERROR.invalidRequest &&
        code !== ERROR.outOfRange
      ) {
        throw error
      }
      return { ok: false, error: { code, message, ...(field ? { field } : {}) } }
    }
  }

  // HTTP and direct callers share a single validation boundary before any locks are taken.
  static prepare(key: string, raw: Incoming): Request | ValidationRefusal {
    if (!CommandInput.validKey(key)) return CommandInput.invalidRequest()
    // The discriminant is trusted by TypeScript, but a JS caller can supply a different kind.
    if (!raw || !CommandInput.validKind(raw.kind)) return CommandInput.invalidRequest()
    const command = CommandInput.decode(raw)
    if ('ok' in command) return command
    const candidate = { ...command, key, payload: CommandInput.canonicalPayload(command.input) }
    return CommandInput.prepared(candidate) ? candidate : CommandInput.invalidRequest()
  }
}
