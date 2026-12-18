import { signal } from '@angular/core'

import { PAGE_SIZE } from '../component-constants.ts'

export class Page {
  private readonly visibleLimit = signal(PAGE_SIZE)
  readonly limit = this.visibleLimit.asReadonly()

  visible<T>(items: readonly T[]): T[] {
    return items.slice(0, this.limit())
  }

  more(): void {
    this.visibleLimit.update((limit: number): number => limit + PAGE_SIZE)
  }
}
