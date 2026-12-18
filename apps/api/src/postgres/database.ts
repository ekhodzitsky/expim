import type { Period, Report } from '@expim/contract/types'

import type { Incoming, WriteResult } from '../domain/types.ts'
import { CommandInput } from '../domain/command-input.ts'

import { SQL } from './constants.ts'
import { integrityError } from './storage-error.ts'
import { ledgerIdentity } from './ledger-identity.ts'
import { Transactions } from './transactions.ts'
import { LedgerSchema } from './maintenance/ledger-schema.ts'
import { ReportReader } from './report/report-reader.ts'
import { LedgerMaintenance } from './maintenance/ledger-maintenance.ts'
import { CommandWriter } from './write/command-writer.ts'
import type { PublishBackup, SaveBackup, Work } from './types.ts'

export class Database {
  private readonly transactions: Transactions
  private readonly connectionUrl: string
  private databaseId?: string

  constructor(url: string) {
    this.connectionUrl = url
    this.transactions = new Transactions(url)
  }
  get url() {
    return this.connectionUrl
  }
  get id() {
    if (!this.databaseId) integrityError()
    return this.databaseId
  }

  private async open(load?: Work<void>) {
    this.databaseId = await this.transactions.write(async (client) => {
      await new LedgerSchema(client).open(load)
      await client.query(SQL.maintenance)
      await new LedgerMaintenance(client).verifyData()
      return ledgerIdentity(client)
    })
  }
  async initialize() {
    await this.open()
  }
  async import(load: Work<void>) {
    await this.open(load)
  }

  async record(key: string, raw: Incoming): Promise<WriteResult> {
    const request = CommandInput.prepare(key, raw)
    if ('ok' in request) return request
    return this.transactions.requestWrite(async (client) => {
      return new CommandWriter(client, this.id, request).record()
    })
  }
  async report(period: Period): Promise<Report> {
    // Catalog, sales and inventory must all reflect the same committed snapshot.
    const snapshot = await this.transactions.requestSnapshot(async (client) => {
      const loaded = await new ReportReader(client).load(period)
      if (loaded.id !== this.id) integrityError()
      return loaded
    })
    return snapshot.finish()
  }
  async verify() {
    await this.transactions.snapshot((client) =>
      new LedgerMaintenance(client).verify(this.databaseId),
    )
  }
  async backup(save: SaveBackup) {
    await this.transactions.write((client) =>
      new LedgerMaintenance(client).backup(save, this.databaseId),
    )
  }
  async rebuild(publish: PublishBackup) {
    await this.transactions.write((client) =>
      new LedgerMaintenance(client).rebuild(publish, this.databaseId),
    )
  }
  async activateRestored(expectedId: string): Promise<string> {
    if (this.databaseId !== undefined) integrityError()
    return this.transactions.write((client) =>
      new LedgerMaintenance(client).activateRestored(expectedId),
    )
  }
  async close() {
    await this.transactions.close()
  }
}
