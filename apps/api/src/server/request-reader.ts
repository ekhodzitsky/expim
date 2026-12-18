import { Fault, parsePeriod } from '@expim/contract'
import { STATUS, ERROR, HEADER, JSON_MIME, UUID_PATTERN } from '@expim/contract/constants'

import { BODY_LIMIT, LOCAL_ORIGIN, MESSAGE, UTF8 } from './server-constants.ts'

function invalid(message: string): never {
  throw new Fault(STATUS.badRequest, { code: ERROR.invalidRequest, message })
}

function tooLarge(): never {
  throw new Fault(STATUS.tooLarge, { code: ERROR.tooLarge, message: MESSAGE.tooLarge })
}

export class RequestReader {
  private readonly request: Request

  constructor(request: Request) {
    this.request = request
  }

  // An exact duplicate query key is an error; URLSearchParams alone would silently keep the last one.
  period() {
    const search = new URL(this.request.url, LOCAL_ORIGIN).searchParams
    const fields = Object.fromEntries(search)
    if (Object.keys(fields).length !== search.size) invalid(MESSAGE.duplicateDate)
    return parsePeriod(fields)
  }

  // Content type, UTF-8 and JSON are checked before any database work; the key is decoded last.
  async command(databaseId: string) {
    const mime = this.request.headers.get(HEADER.contentType)?.split(';')[0]?.trim().toLowerCase()
    if (mime !== JSON_MIME) {
      throw new Fault(STATUS.unsupportedType, {
        code: ERROR.unsupportedType,
        message: MESSAGE.json,
      })
    }
    const body = await this.body()
    const key = this.commandKey(databaseId)
    try {
      const text = new TextDecoder(UTF8, { fatal: true }).decode(body)
      const input: unknown = JSON.parse(text)
      return { key, input }
    } catch {
      invalid(MESSAGE.invalidJson)
    }
  }

  // Content-Length is a fast rejection; the streaming count enforces the same limit when it lies.
  private async body(): Promise<Uint8Array> {
    if (Number(this.request.headers.get('content-length') ?? 0) > BODY_LIMIT) tooLarge()
    const reader = this.request.body?.getReader()
    if (!reader) return new Uint8Array()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      total += chunk.value.byteLength
      if (total > BODY_LIMIT) {
        await reader.cancel()
        tooLarge()
      }
      chunks.push(chunk.value)
    }
    const body = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      body.set(chunk, offset)
      offset += chunk.byteLength
    }
    return body
  }

  // Both ids are lower-case UUIDs and the command must target the database that rendered the form.
  private commandKey(databaseId: string) {
    const key = this.request.headers.get(HEADER.key)?.toLowerCase()
    if (!key || !UUID_PATTERN.test(key)) invalid(MESSAGE.key)
    const target = this.request.headers.get(HEADER.database)?.toLowerCase()
    if (!target || !UUID_PATTERN.test(target)) invalid(MESSAGE.refresh)
    if (target !== databaseId) {
      throw new Fault(STATUS.conflict, {
        code: ERROR.databaseMismatch,
        message: MESSAGE.mismatch,
      })
    }
    return key
  }
}
