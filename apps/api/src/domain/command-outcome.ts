import { parseResult } from '@expim/contract'
import { ERROR, FIELD } from '@expim/contract/constants'

import { MESSAGE } from './constants.ts'
import type { Command, Saved, Refused } from './types.ts'

export class CommandOutcome {
  private constructor() {}

  static refused(date: string, quantity: bigint): Refused {
    const shortage = String(quantity)
    return {
      ok: false,
      error: {
        code: ERROR.insufficientStock,
        date,
        shortage,
        message: MESSAGE.shortage(date.split('-').reverse().join('.'), shortage),
      },
    }
  }

  static saved(kind: Command['kind'], id: bigint, replayed: boolean): Saved {
    return { ok: true, result: parseResult({ kind, id: String(id) }), replayed }
  }

  static missingListing(): Refused {
    return {
      ok: false,
      error: { code: ERROR.unknownListing, field: FIELD.market, message: MESSAGE.listing },
    }
  }

  static missingProduct(): Refused {
    return {
      ok: false,
      error: { code: ERROR.invalidField, field: FIELD.productId, message: MESSAGE.product },
    }
  }

  static conflict(): Refused {
    return { ok: false, error: { code: ERROR.keyConflict, message: MESSAGE.conflict } }
  }
}
