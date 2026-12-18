import {
  afterNextRender,
  Component,
  DOCUMENT,
  EnvironmentInjector,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core'
import type { ElementRef, OnDestroy } from '@angular/core'

import { DIALOG_FOCUS_FALLBACK_SELECTOR } from '../../component-constants.ts'

@Component({
  selector: 'expim-dialog',
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.css',
})
export class DialogComponent implements OnDestroy {
  readonly label = input.required<string>()
  readonly side = input(false)
  readonly closed = output()
  private readonly document = inject(DOCUMENT)
  private readonly environment = inject(EnvironmentInjector)
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog')
  private trigger?: Element | null

  constructor() {
    afterNextRender({
      earlyRead: (): Element | null => this.document.activeElement,
      write: (trigger: Element | null): void => {
        this.dialog().nativeElement.showModal()
        this.trigger = trigger
      },
    })
  }

  protected cancel(event: Event): void {
    event.preventDefault()
    this.closed.emit()
  }

  ngOnDestroy(): void {
    const trigger = this.trigger
    if (trigger === undefined) return
    // Removing the native dialog releases modal focus. Let any newly opened dialog focus first.
    afterNextRender((): void => this.restoreFocus(trigger), { injector: this.environment })
  }

  private restoreFocus(trigger: Element | null): void {
    if (!this.focusIsUnassigned()) return
    if (trigger instanceof HTMLElement && trigger.isConnected)
      trigger.focus({ preventScroll: true })
    if (this.focusIsUnassigned()) {
      this.document
        .querySelector<HTMLElement>(DIALOG_FOCUS_FALLBACK_SELECTOR)
        ?.focus({ preventScroll: true })
    }
  }

  private focusIsUnassigned(): boolean {
    const active = this.document.activeElement
    return active === null || active === this.document.body
  }
}
