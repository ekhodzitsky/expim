import {
  FAILURE_REASON,
  SHUTDOWN_DEADLINE_MS,
  SHUTDOWN_SIGNALS,
  STAGE,
} from './server-constants.ts'
import { failure, failureReason } from './diagnostic.ts'

export class ServerShutdown {
  private readonly release: () => Promise<void>
  private readonly timeout: number
  private closing?: Promise<void>

  constructor(release: () => Promise<void>, timeout = SHUTDOWN_DEADLINE_MS) {
    this.release = release
    this.timeout = timeout
  }

  listen(): void {
    for (const signal of SHUTDOWN_SIGNALS) process.on(signal, this.signal)
  }

  private readonly signal = (): void => {
    void this.close()
  }

  // Repeated signals and close calls share one drain; it starts at most once.
  close(): Promise<void> {
    this.closing ??= this.drain()
    return this.closing
  }

  private async drain(): Promise<void> {
    const deadline = setTimeout(() => {
      failure(STAGE.shutdown, FAILURE_REASON.deadline)
      // Any unknown COMMIT outcome is resolved by replaying the same key.
      process.exit(1)
    }, this.timeout)
    try {
      await this.release()
    } catch (error) {
      failure(STAGE.shutdown, failureReason(error))
      process.exitCode = 1
    } finally {
      clearTimeout(deadline)
      for (const signal of SHUTDOWN_SIGNALS) process.off(signal, this.signal)
    }
  }
}
