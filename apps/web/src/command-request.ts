import { API, HEADER, JSON_MIME, POST, STATUS } from '@expim/contract/constants'

import { apiUrl } from './api-origin.ts'
import { classifyCommandReply } from './command-reply.ts'
import { REFUSALS, REQUEST_TIMEOUT_MS, SUBMISSION } from './constants.ts'
import type { Intent, SubmissionResult } from './types.ts'

export async function sendCommand(intent: Intent): Promise<SubmissionResult> {
  const response = await fetch(apiUrl(API[intent.path]), {
    method: POST,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      [HEADER.contentType]: JSON_MIME,
      [HEADER.key]: intent.key,
      [HEADER.database]: intent.databaseId,
    },
    body: intent.body,
  })
  const classifiable =
    response.status === STATUS.ok ||
    response.status === STATUS.created ||
    REFUSALS.has(response.status)
  if (!classifiable) return { kind: SUBMISSION.uncertain, intent }
  return classifyCommandReply(response.status, await response.json(), intent)
}
