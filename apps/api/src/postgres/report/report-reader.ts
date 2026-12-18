import type { PoolClient } from 'pg'
import { MAX_DATE } from '@expim/contract/constants'
import type { Period, Report } from '@expim/contract'

import { ReportCalculation } from '../../report/report-calculation.ts'
import type { AllocationFact, SaleFact } from '../../report/types.ts'
import { ReportIntegrityError } from '../../report/report-integrity-error.ts'
import { integrityError } from '../storage-error.ts'
import { ledgerIdentity } from '../ledger-identity.ts'

import { ReportQueries } from './report-queries.ts'
import type { ReportSnapshot } from './report-types.ts'

export class ReportReader {
  private readonly client: PoolClient
  private readonly queries: ReportQueries

  constructor(client: PoolClient) {
    this.client = client
    this.queries = new ReportQueries(client)
  }

  async load(period: Period): Promise<ReportSnapshot> {
    try {
      return await this.readSnapshot(period)
    } catch (error) {
      if (error instanceof ReportIntegrityError) integrityError()
      throw error
    }
  }

  // The caller owns the repeatable-read transaction for the cursor and all queries.
  private async readSnapshot(period: Period): Promise<ReportSnapshot> {
    const id = await ledgerIdentity(this.client, false)
    const end = period.to ?? MAX_DATE
    const from = period.from ?? undefined
    // Probe every report join against base tables before reading the view.
    if ((await this.queries.integrity(end)).rowCount) integrityError()
    // Sales before the period are read via history first; they consume lots but are not reported.
    const calculation = ReportCalculation.open(id, period, {
      catalog: await this.queries.catalog(),
      receipts: await this.queries.arrivals(end),
    })
    if (from) {
      for await (const batch of this.queries.history(from)) {
        calculation.addSales(batch.sales, batch.allocations)
      }
    }
    const sales = await this.queries.sold(end, from)
    const allocations = await this.queries.links(end, from)
    let report: Report | undefined
    return {
      id,
      // Build lazily and cache the successful result so validation happens exactly once.
      finish: (): Report => (report ??= this.finish(calculation, sales, allocations)),
    }
  }

  private finish(
    calculation: ReportCalculation,
    sales: readonly SaleFact[],
    allocations: readonly AllocationFact[],
  ): Report {
    try {
      calculation.addSales(sales, allocations)
      return calculation.build()
    } catch (error) {
      if (error instanceof ReportIntegrityError) integrityError()
      throw error
    }
  }

  // One-shot convenience used by comparison tooling; HTTP uses the transaction-bound snapshot.
  async read(period: Period): Promise<Report> {
    const snapshot = await this.load(period)
    return snapshot.finish()
  }
}
