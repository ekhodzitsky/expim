// Domain vocabulary used in JSON and storage values.
export const MARKET = { ozon: 'Ozon', wb: 'WB' } as const

// Kinds of stock movement accepted by command endpoints.
export const KIND = { sale: 'sale', receipt: 'receipt' } as const

// Wire field names shared by the contract and decoders.
export const FIELD = {
  id: 'id',
  receiptId: 'receiptId',
  saleId: 'saleId',
  soldQuantity: 'soldQuantity',
  basisPoints: 'basisPoints',
  expense: 'expense',
  from: 'from',
  to: 'to',
  amount: 'amount',
  field: 'field',
  code: 'code',
  message: 'message',
  shortage: 'shortage',
  kind: 'kind',
  date: 'date',
  price: 'price',
  productId: 'productId',
  quantity: 'quantity',
  market: 'market',
  commission: 'commission',
  logistics: 'logistics',
  ads: 'ads',
  unitCost: 'unitCost',
  unitPrice: 'unitPrice',
} as const

// The three marketplace fees always follow the same field order.
export const FEE_KINDS = [FIELD.commission, FIELD.logistics, FIELD.ads] as const

// Supported calendar range for every date on the wire.
export const MIN_DATE = '0001-01-01'

// Largest supported calendar date on the wire.
export const MAX_DATE = '9999-12-31'
