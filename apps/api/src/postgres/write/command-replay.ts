import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { PoolClient } from 'pg'

import { CommandOutcome } from '../../domain/command-outcome.ts'
import type { Request, WriteResult } from '../../domain/types.ts'
import { OUTCOME } from '../constants.ts'
import { integrityError } from '../storage-error.ts'
import { commands, operations } from '../schema.ts'
import { decodeRefusal } from '../stored-refusal.ts'

export class CommandReplay {
  private readonly db

  constructor(client: PoolClient) {
    this.db = drizzle(client)
  }

  // The writer holds the command key lock while reading the saved outcome.
  async find({ key, kind, payload }: Request): Promise<WriteResult | undefined> {
    const row = await this.lookup(key)
    if (!row) return
    const { command, operation } = row
    if (command.kind !== kind || command.canonical_payload !== payload) {
      return CommandOutcome.conflict()
    }
    if (command.outcome === OUTCOME.refused) {
      if (operation !== null) integrityError()
      return decodeRefusal({ kind, payload, day: command.refusal_date, shortage: command.shortage })
    }
    return this.confirmed(kind, operation)
  }

  private async lookup(key: string) {
    const [row] = await this.db
      .select({ command: commands, operation: operations })
      .from(commands)
      .leftJoin(operations, eq(operations.command_id, commands.id))
      .where(eq(commands.id, key))
    return row
  }

  private confirmed(kind: Request['kind'], operation: typeof operations.$inferSelect | null) {
    if (!operation || operation.kind !== kind) integrityError()
    return CommandOutcome.saved(kind, operation.id, true)
  }
}
