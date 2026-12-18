import { Fault } from '@expim/contract'
import { ERROR, ERROR_STATUS, HEADER, JSON_MIME, NO_STORE, STATUS } from '@expim/contract/constants'
import type { ApiError } from '@expim/contract/types'

import { StorageError } from '../postgres/storage-error.ts'

import { failure, failureReason } from './diagnostic.ts'
import { MESSAGE, STAGE, UTF8 } from './server-constants.ts'

function describe(error: unknown): { status: number; body: ApiError } {
  if (error instanceof Fault) return { status: error.status, body: error.error }
  if (error instanceof StorageError) {
    const status = ERROR_STATUS[error.code]
    return { status, body: { code: error.code, message: error.message } }
  }
  return {
    status: STATUS.internalError,
    body: { code: ERROR.internal, message: MESSAGE.internal },
  }
}

export function httpErrorResponse(error: unknown): Response {
  const { status, body } = describe(error)
  if (status === STATUS.internalError) {
    failure(STAGE.request, error instanceof StorageError ? error.code : failureReason(error))
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      [HEADER.contentType]: `${JSON_MIME}; charset=${UTF8}`,
      [HEADER.cacheControl]: NO_STORE,
    },
  })
}
