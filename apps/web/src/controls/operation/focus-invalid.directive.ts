import { afterRenderEffect, Directive, ElementRef, inject, input } from '@angular/core'
import type { ApiError } from '@expim/contract'

import { INVALID_FIELD_SELECTOR } from '../../component-constants.ts'

@Directive({ selector: '[expimFocusInvalid]' })
export class FocusInvalidDirective {
  readonly expimFocusInvalid = input<ApiError>()
  private readonly form = inject<ElementRef<HTMLFormElement>>(ElementRef)

  constructor() {
    afterRenderEffect((): void => {
      if (!this.expimFocusInvalid()) return
      // The dialog opens in its own render callback. Focus after that callback has run.
      queueMicrotask((): void => {
        this.form.nativeElement.querySelector<HTMLElement>(INVALID_FIELD_SELECTOR)?.focus()
      })
    })
  }
}
