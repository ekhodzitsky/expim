import { Component, computed, input, output, signal, viewChild } from '@angular/core'
import type { ElementRef, OnInit } from '@angular/core'
import { FIELD, ZERO } from '@expim/contract/constants'
import type { ApiError, Product } from '@expim/contract'

import { ISO_DATE_LOCALE } from '../../component-constants.ts'
import { SUBMISSION } from '../../constants.ts'
import { prepare } from '../../draft.ts'
import type { Intent } from '../../types.ts'
import { DialogComponent } from '../dialog/dialog.component.ts'

import { FocusInvalidDirective } from './focus-invalid.directive.ts'
import { OPERATION_FIELDS } from './operation-constants.ts'
import type {
  OperationContext,
  OperationSelection,
  OperationSubmission,
} from './operation-types.ts'
import { SaleFeesComponent } from './sale-fees/sale-fees.component.ts'
import { OperationSubmitComponent } from './submit/operation-submit.component.ts'

@Component({
  selector: 'expim-operation',
  imports: [DialogComponent, FocusInvalidDirective, SaleFeesComponent, OperationSubmitComponent],
  templateUrl: './operation.component.html',
  styleUrl: './operation.component.css',
})
export class OperationComponent implements OnInit {
  readonly context = input.required<OperationContext>()
  readonly submission = input.required<OperationSubmission>()
  readonly closed = output()
  readonly submitted = output<Intent>()
  readonly retryRequested = output()
  readonly validationChanged = output<ApiError | undefined>()
  protected readonly formFields = OPERATION_FIELDS
  protected readonly editable = computed((): boolean => this.submission().kind === SUBMISSION.idle)
  protected readonly sale = signal(false)
  protected readonly selection = signal<OperationSelection>({ productId: '', market: '' })
  protected readonly markets = computed(
    (): Product['markets'] =>
      this.context().products.find(
        (item: Product): boolean => item.id === this.selection().productId,
      )?.markets ?? [],
  )
  protected readonly error = computed((): ApiError | undefined => {
    const submission = this.submission()
    return submission.kind === SUBMISSION.idle ? submission.error : undefined
  })
  protected fields = {
    date: '',
    quantity: '',
    price: '',
    commission: ZERO,
    logistics: ZERO,
    ads: ZERO,
  }
  private readonly form = viewChild.required<ElementRef<HTMLFormElement>>('form')

  ngOnInit(): void {
    const { draft, products } = this.context()
    if (!draft) {
      this.fields.date = new Date().toLocaleDateString(ISO_DATE_LOCALE)
      this.changeProduct(products[0]?.id ?? '')
      return
    }
    const { date, quantity, price, commission, logistics, ads, productId, market } = draft
    this.fields = { date, quantity, price, commission, logistics, ads }
    this.selection.set({ productId, market })
    this.sale.set(Boolean(market))
  }

  protected invalid(name: string): boolean {
    const field = this.error()?.field
    return (
      field === name ||
      (name === FIELD.price && (field === FIELD.unitCost || field === FIELD.unitPrice))
    )
  }

  protected submit(event: Event): void {
    event.preventDefault()
    if (!this.editable()) return
    const result = prepare(this.form().nativeElement, this.sale(), this.context().databaseId)
    if (!result.ok) return this.validationChanged.emit(result.error)
    this.submitted.emit(result.intent)
  }

  protected changeKind(sale: boolean): void {
    this.sale.set(sale)
    this.validationChanged.emit(undefined)
  }

  protected changeProduct(product: string): void {
    this.selection.set({ productId: product, market: '' })
  }

  protected selectMarket(market: string): void {
    this.selection.set({ productId: this.selection().productId, market })
  }
}
