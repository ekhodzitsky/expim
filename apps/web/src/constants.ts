import { ERROR_STATUS, REFUSAL_ERRORS } from '@expim/contract/constants'

// Timeout for one web API request, in milliseconds.
export const REQUEST_TIMEOUT_MS = 15_000

// Meta tag name that carries the API origin.
export const API_ORIGIN_META = 'expim-api-origin'

// Session-storage keys for pending submissions.
export const STORAGE = { pending: 'expim.pending', legacy: 'expim.pending.legacy' } as const

// Stored marker after a pending intent has been cleared.
export const CLEARED_INTENT = 'cleared'

// Message shown when the pending marker cannot be removed.
export const STORAGE_CLEANUP_ERROR = {
  code: 'storage',
  message: 'Не удалось снять напоминание. Разрешите хранилище вкладки и повторите.',
} as const

// States of the background command submission.
export const SUBMISSION = {
  idle: 'idle',
  sending: 'sending',
  uncertain: 'uncertain',
  mismatch: 'mismatch',
  legacy: 'legacy',
  damaged: 'damaged',
  rejected: 'rejected',
  saved: 'saved',
  invalid: 'invalid',
} as const

// HTTP statuses that the client may classify as final refusals.
function refusalStatuses(): ReadonlyMap<number, readonly string[]> {
  const byStatus = new Map<number, string[]>()
  for (const code of REFUSAL_ERRORS) {
    const status = ERROR_STATUS[code]
    const codes = byStatus.get(status) ?? []
    codes.push(code)
    byStatus.set(status, codes)
  }
  return byStatus
}

// HTTP statuses mapped to refusal codes the client can trust.
export const REFUSALS = refusalStatuses()

// Visible labels of the main tabs.
export const PAGE = { overview: 'Обзор', journal: 'Операции', stock: 'Остатки' } as const

// Names of the mutually exclusive side panels.
export const PANEL = { period: 'period', operation: 'operation' } as const

// Message shown when the pending intent cannot be stored.
export const STORAGE_ERROR = {
  code: 'storage',
  message: 'Не удалось сохранить данные отправки. Разрешите хранилище вкладки.',
} as const

// Messages for the report loading failure categories.
export const LOAD_ERROR = {
  integrity: 'Нарушена целостность данных. До восстановления партий отчёт недоступен.',
  other: 'Не удалось загрузить отчёт.',
  foreignDraft: 'Операция отклонена. База изменилась, перенос черновика заблокирован.',
} as const
