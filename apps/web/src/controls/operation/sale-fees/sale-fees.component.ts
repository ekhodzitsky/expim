import { Component, input, output } from '@angular/core'
import type { ApiError } from '@expim/contract'

import { ENTRY_ERROR_ID, FEES } from '../../../component-constants.ts'

import type { FeeAmounts, FeeChange } from './fee-types.ts'

@Component({
  selector: 'expim-sale-fees',
  templateUrl: './sale-fees.component.html',
  styleUrl: './sale-fees.component.css',
})
export class SaleFeesComponent {
  readonly amounts = input.required<FeeAmounts>()
  readonly error = input<ApiError>()
  readonly amountChanged = output<FeeChange>()
  protected readonly errorId = ENTRY_ERROR_ID
  protected readonly fees = FEES

  protected invalid(field: keyof FeeAmounts): boolean {
    return this.error()?.field === field
  }
}
