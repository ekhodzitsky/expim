import { readFileSync } from 'node:fs'

import { DEMO_KEY } from '../domain/constants.ts'

import type { DemoFact } from './stored-command-types.ts'

// Marker that identifies the seeded demo command payloads.
export const DEMO_PREFIX = 'demo:'

// Read every command fact needed by the primary-ledger check.
export const STORED_COMMANDS = readFileSync(
  new URL('../../sql/postgres/maintenance/primary-commands.sql', import.meta.url),
  'utf8',
)

// The original six demo commands contain only a marker. Keep their reference values
// independent of the database, the seed script and the projection under test.
export const DEMO_FACTS: ReadonlyMap<string, DemoFact> = new Map([
  [
    DEMO_KEY.firstReceipt,
    {
      id: '1',
      sku: null,
      payload: '{"date":"2026-12-01","productId":"1","quantity":"1","unitCost":"80000"}',
    },
  ],
  [
    DEMO_KEY.secondReceipt,
    {
      id: '2',
      sku: null,
      payload: '{"date":"2026-12-03","productId":"1","quantity":"3","unitCost":"100000"}',
    },
  ],
  [
    DEMO_KEY.thirdReceipt,
    {
      id: '3',
      sku: null,
      payload: '{"date":"2026-12-04","productId":"2","quantity":"5","unitCost":"60000"}',
    },
  ],
  [
    DEMO_KEY.firstSale,
    {
      id: '4',
      sku: 'OZ-A',
      payload:
        '{"ads":"15000","commission":"30000","date":"2026-12-05","logistics":"10000","market":"Ozon","productId":"1","quantity":"2","unitPrice":"150000"}',
    },
  ],
  [
    DEMO_KEY.secondSale,
    {
      id: '5',
      sku: 'WB-A',
      payload:
        '{"ads":"10000","commission":"15000","date":"2026-12-06","logistics":"5000","market":"WB","productId":"1","quantity":"1","unitPrice":"150000"}',
    },
  ],
  [
    DEMO_KEY.thirdSale,
    {
      id: '6',
      sku: 'OZ-B',
      payload:
        '{"ads":"8000","commission":"24000","date":"2026-12-07","logistics":"12000","market":"Ozon","productId":"2","quantity":"2","unitPrice":"120000"}',
    },
  ],
])
