import type {
  ReceiptId,
  Expense,
  Price,
  BasisPoints,
  ProductId,
  Report,
  Result,
  SaleInput,
  SaleId,
  Quantity,
  Money,
  Rubles,
} from '@expim/contract'

import type { Movement, ReceiptMovementId, SaleMovementId } from '../src/domain/fifo-types.ts'
import type { Command, Request } from '../src/domain/types.ts'

type Separate<A, B> = A extends B ? false : B extends A ? false : true
type Rejects<T, U> = [T] extends [U] ? false : true
type AllTrue<T extends readonly true[]> = T

// Any accidental widening of a decoded field must break the type check.
export type ContractChecks = AllTrue<
  [
    Separate<ReceiptId, SaleId>,
    Separate<Money, Rubles>,
    Separate<Quantity, Money>,
    Separate<BasisPoints, Money>,
    Separate<ProductId, SaleId>,
    Separate<Price, Expense>,
    Rejects<string, Money>,
    Rejects<string, ProductId>,
    Rejects<Money, Expense>,
    Rejects<Money, Price>,
    Rejects<{ [K in keyof SaleInput]: string }, SaleInput>,
    Rejects<{ kind: 'receipt'; id: SaleId }, Result>,
    Rejects<Report['sales'], unknown[]>,
    Rejects<string, BasisPoints>,
    Rejects<string, Quantity>,
    Rejects<string, SaleId>,
    Rejects<string, ReceiptId>,
    Rejects<string, SaleInput['unitPrice']>,
    Rejects<Expense, SaleInput['unitPrice']>,
    Rejects<Price, SaleInput['commission']>,
  ]
>

// FIFO identities and prepared commands must stay narrower than their raw shapes.
export type DomainChecks = AllTrue<
  [
    Separate<ReceiptMovementId, SaleMovementId>,
    Rejects<bigint, ReceiptMovementId>,
    Rejects<bigint, SaleMovementId>,
    Rejects<{ kind: 'receipt'; id: SaleMovementId; date: string; quantity: bigint }, Movement>,
    Rejects<{ kind: 'sale'; id: ReceiptMovementId; date: string; quantity: bigint }, Movement>,
    Rejects<Command & { key: string; payload: string }, Request>,
    Rejects<Command, Request>,
  ]
>
