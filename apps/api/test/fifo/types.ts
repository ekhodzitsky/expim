import type { Movement } from '../../src/domain/fifo-types.ts'
export type Entry = Movement & { product: number; price: bigint }
