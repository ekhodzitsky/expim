import { parseReport, parseResult } from '@expim/contract'
import type { APIResponse, Request, Page } from '@playwright/test'

import { test, expect } from './fixture.ts'
import { button, pauseRequest, period, receipt } from './actions.ts'

const post = '**/api/receipts'
const get = '**/api/report*'
const intent = (request: Request) => ({
  key: request.headers()['idempotency-key'],
  databaseId: request.headers()['x-database-id'],
  body: request.postData(),
})

function captureAttempts(page: Page) {
  const attempts: ReturnType<typeof intent>[] = []
  page.on('request', (req) => {
    if (req.url().endsWith('/api/receipts')) attempts.push(intent(req))
  })
  return attempts
}
for (const committed of [false, true]) {
  const name = committed ? 'потерян ответ' : 'потерян запрос'
  test(`${name} — явный повтор не дублирует запись`, async ({ page, request }) => {
    let original: string | undefined
    const attempts = captureAttempts(page)
    await page.route(
      post,
      async (route) => {
        if (committed) original = parseResult(await (await route.fetch()).json()).id
        await route.abort()
      },
      { times: 1 },
    )
    await receipt(page)
    const retry = button(page, 'Повторить отправку')
    await expect(retry).toBeVisible()
    await page.reload()
    await expect(retry).toBeVisible()
    expect(attempts).toHaveLength(1)
    const response = page.waitForResponse(post)
    await retry.click()
    expect((await response).status()).toBe(committed ? 200 : 201)
    const result = parseResult(await (await response).json())
    if (committed) expect(result.id).toBe(original)
    await expect(page.getByTestId('profit')).toContainText(/1\s*710/)
    expect(attempts[0]?.key).toBeTruthy()
    expect(attempts).toEqual([attempts[0], attempts[0]])
    const report = parseReport(await (await request.get('/api/report')).json())
    expect(report.receipts).toHaveLength(4)
    expect(attempts[0]?.databaseId).toBe(report.databaseId)
    expect(report.receipts.some((row) => row.id === result.id)).toBe(true)
  })
}

test('Сбой обновления после подтверждения повторяет только GET', async ({ page }) => {
  const attempts = captureAttempts(page)
  await page.route(get, (route) => route.abort(), { times: 1 })
  await receipt(page)
  await button(page, 'Обновить отчёт').click()
  await expect(page.getByTestId('profit')).toContainText(/1\s*710/)
  expect(attempts).toHaveLength(1)
})

test('Смена периода до подтверждения записи сохраняется', async ({ page }) => {
  const { started, resume } = await pauseRequest(page, post)
  await receipt(page)
  await started.promise
  await page.keyboard.press('Escape')
  await period(page, '05')
  await expect(page.getByTestId('profit')).toContainText('650')
  resume.resolve()
  await expect(page.getByTestId('profit')).toContainText('750')
  await expect(page.getByTestId('period')).toContainText('05.12')
})

test('Поздний ответ за тот же период не затирает пересчёт', async ({ page }) => {
  const ready = Promise.withResolvers<void>()
  const { resume } = await pauseRequest(page, get, async (route, wait) => {
    const response: APIResponse = await route.fetch()
    ready.resolve()
    await wait
    await route.fulfill({ response })
  })
  await period(page, '05', '07')
  await ready.promise
  await period(page, '06')
  await expect(page.getByTestId('profit')).toContainText('200')
  await period(page, '05', '07')
  await expect(page.getByTestId('profit')).toContainText(/1\s*610/)
  await receipt(page)
  await expect(page.getByTestId('profit')).toContainText(/1\s*710/)
  const late = page.waitForResponse(get)
  resume.resolve()
  await (await late).finished()
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  )
  await expect(page.getByTestId('profit')).toContainText(/1\s*710/)
})
