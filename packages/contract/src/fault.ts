import type { ApiError } from './types.ts'

export class Fault extends Error {
  readonly status: number
  readonly error: ApiError
  constructor(status: number, error: ApiError) {
    super(error.message)
    this.name = 'Fault'
    this.status = status
    this.error = error
  }
}
