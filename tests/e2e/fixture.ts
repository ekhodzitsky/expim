import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { test as base, expect } from '@playwright/test'

import { temporaryDatabase } from '../../apps/api/test/postgres/fixture.ts'
import type { Ledger } from './types.ts'

const serverEntry = fileURLToPath(new URL('../../apps/api/src/main.ts', import.meta.url))

async function start(port = '0') {
  const temp = await temporaryDatabase()
  const proc = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: port, DATABASE_URL: temp.url },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const exit = once(proc, 'exit')
  async function stop() {
    proc.kill()
    await exit
    await temp.drop()
  }
  const output = createInterface({ input: proc.stdout })
  for await (const line of output) {
    const url = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    if (url) return { url, stop }
  }
  await stop()
  throw new Error('Сервер завершился до выдачи локального адреса')
}

export const test = base.extend<{ ledger: Ledger }>({
  page: async ({ page }, use) => {
    await page.goto('/')
    await expect(page.getByTestId('profit')).toContainText(/1\s*610/)
    await use(page)
  },
  ledger: async ({ browser }, use) => {
    expect(browser.isConnected()).toBe(true)
    let server = await start()
    const { url } = server
    async function restart() {
      await server.stop()
      server = await start(new URL(url).port)
      expect(server.url).toBe(url)
    }
    try {
      await use({ url, restart })
    } finally {
      await server.stop()
    }
  },
  baseURL: async ({ ledger }, use) => use(ledger.url),
})

export { expect }
