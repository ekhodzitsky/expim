import { parseReport, parseResult } from '@expim/contract'
import type { Page } from '@playwright/test'

import { test, expect } from './fixture.ts'
import { button, pauseRequest, period, receipt } from './actions.ts'

const post = '**/api/receipts'
const get = '**/api/report*'

async function shortenTimeout(page: Page) {
  await page.evaluate(() => {
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    AbortSignal.timeout = (duration) => timeout(Math.min(duration, 1000))
  })
}

async function commitBeforeTimeout(page: Page) {
  const committed = Promise.withResolvers<string>()
  const { resume } = await pauseRequest(page, post, async (route, wait) => {
    const saved = await route.fetch()
    committed.resolve(parseResult(await saved.json()).id)
    await wait
    await route.abort()
  })
  return { committed, resume }
}

test('Время ожидания отчёта ограничено, чтение можно повторить', async ({ page }) => {
  const { resume } = await pauseRequest(page, get, async (route, wait) => {
    await wait
    await route.abort()
  })

  try {
    await shortenTimeout(page)
    await period(page, '05')
    await expect(page.getByRole('alert')).toContainText('Не удалось загрузить отчёт')
    await button(page, 'Обновить отчёт').click()
    await expect(page.getByTestId('profit')).toContainText('650')
  } finally {
    resume.resolve()
  }
})

test('Тайм-аут после фиксации сохраняет ID команды и позволяет повторить запрос', async ({
  page,
  request,
}) => {
  const { committed, resume } = await commitBeforeTimeout(page)

  try {
    await shortenTimeout(page)
    const first = page.waitForRequest(post)
    await receipt(page)
    const originalId = await committed.promise
    const retry = button(page, 'Повторить отправку')
    await expect(retry).toBeVisible()
    const result = page.waitForResponse(post)
    await retry.click()
    const replay = await result
    expect(replay.status()).toBe(200)
    expect(replay.request().headers()['idempotency-key']).toBe(
      (await first).headers()['idempotency-key'],
    )
    expect(parseResult(await replay.json()).id).toBe(originalId)
    const report = parseReport(await (await request.get('/api/report')).json())
    expect(report.receipts).toHaveLength(4)
  } finally {
    resume.resolve()
  }
})
