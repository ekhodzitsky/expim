import { MESSAGE } from './server-constants.ts'

export class InvalidPortError extends Error {
  constructor() {
    super(MESSAGE.port)
    this.name = 'InvalidPortError'
  }
}
