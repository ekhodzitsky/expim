import { Injectable, signal } from '@angular/core'
import { API, FIELD, ERROR, NO_STORE } from '@expim/contract/constants'
import { parseError, parseReport, type Period, type Product, type Report } from '@expim/contract'

import { apiUrl } from './api-origin.ts'
import { LOAD_ERROR, REQUEST_TIMEOUT_MS } from './constants.ts'

export function date(value: string): string {
  return value.split('-').reverse().join('.')
}

export function caption({ from, to }: Period): string {
  if (from && to) return from === to ? date(from) : `${date(from)} — ${date(to)}`
  if (from) return `С ${date(from)}`
  if (to) return `По ${date(to)}`
  return 'Весь период'
}

function initial(): Period {
  const params = new URLSearchParams(location.search)
  return { from: params.get(FIELD.from) || null, to: params.get(FIELD.to) || null }
}

function search(period: Period): string {
  const params = new URLSearchParams()
  if (period.from) params.set(FIELD.from, period.from)
  if (period.to) params.set(FIELD.to, period.to)
  return params.size ? `?${params}` : ''
}

@Injectable()
export class Dashboard {
  private readonly periodState = signal<Period>(initial())
  private readonly reportState = signal<Report | undefined>(undefined)
  private readonly loadingState = signal(false)
  private readonly errorState = signal('')
  private currentRequest?: AbortSignal

  get period(): Period {
    return this.periodState()
  }

  get data(): Report | undefined {
    return this.reportState()
  }

  get loading(): boolean {
    return this.loadingState()
  }

  get error(): string {
    return this.errorState()
  }

  async load(period: Period = this.period): Promise<void> {
    this.periodState.set(period)
    // Two requests can share a period if the user switches away and back.
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    this.currentRequest = signal
    this.errorState.set('')
    this.loadingState.set(true)
    try {
      const suffix = search(period)
      history.replaceState(null, '', `${location.pathname}${suffix}`)
      const response = await fetch(apiUrl(`${API.report}${suffix}`), {
        cache: NO_STORE,
        signal,
      })
      if (!response.ok) {
        const failure = parseError(await response.json())
        throw new Error(failure.code)
      }
      const data = parseReport(await response.json())
      if (signal !== this.currentRequest) return
      if (data.period.from !== period.from || data.period.to !== period.to) throw new Error()
      this.reportState.set(data)
    } catch (error) {
      if (signal === this.currentRequest) {
        this.reportState.set(undefined)
        this.errorState.set(loadError(error))
      }
    } finally {
      if (signal === this.currentRequest) this.loadingState.set(false)
    }
  }
}

export function nameOf(report: Report, id: string): string {
  return report.products.find((p: Product): boolean => p.id === id)?.name ?? id
}

function loadError(error: unknown): string {
  return error instanceof Error && error.message === ERROR.integrity
    ? LOAD_ERROR.integrity
    : LOAD_ERROR.other
}
