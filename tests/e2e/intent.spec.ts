import { parseReport } from '@expim/contract'
import type { Page } from '@playwright/test'

import { test, expect } from './fixture.ts'
import { button, fits, period, receipt, sale } from './actions.ts'

const postSale = '**/api/sales'
const retry = 'Повторить отправку'
const dismiss = 'Снять отправку'

async function offlineSale(page: Page) {
  await page.context().setOffline(true)
  try {
    await sale(page, '599,90', '1')
    await expect(button(page, retry)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).not.toBeVisible()
  } finally {
    await page.context().setOffline(false)
  }
}

async function checkDraft(page: Page) {
  await expect(page.getByRole('dialog')).toContainText('06.12.2026')
  await expect(page.getByLabel('Дата', { exact: true })).toHaveValue('2026-12-04')
  await expect(page.getByRole('combobox', { name: 'Товар' })).toHaveValue('1')
  await expect(page.getByLabel('Площадка')).toHaveValue('Ozon')
  await expect(page.getByLabel('Количество')).toHaveValue('2')
  await expect(page.getByLabel(/Цена за штуку/)).toHaveValue(/599[.,]90/)
  await expect(page.getByLabel(/Комиссия/)).toHaveValue(/0[.,]10?/)
  await fits(page)
}

for (const reload of [false, true]) {
  test(`Отказ после офлайн-продажи восстанавливает ввод ${
    reload ? 'с перезагрузкой' : 'после Escape'
  }`, async ({ page }) => {
    await offlineSale(page)
    if (reload) await page.reload()
    const refused = page.waitForResponse(postSale)
    await button(page, retry).click()
    const first = await refused
    expect(first.status()).toBe(409)
    await button(page, 'Исправить операцию').click()
    await checkDraft(page)
    await page.getByLabel('Количество').fill('1')
    const confirmed = page.waitForResponse(postSale)
    await button(page, 'Сохранить').click()
    const second = await confirmed
    expect(second.status()).toBe(201)
    expect(second.request().headers()['idempotency-key']).not.toBe(
      first.request().headers()['idempotency-key'],
    )
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(page.getByTestId('profit')).toContainText(/1\s*209,80/)
  })
}

test('Перезапуск с другой базой на том же порту исключает перенос намерения', async ({
  page,
  ledger,
  request,
}) => {
  const before = parseReport(await (await request.get('/api/report')).json())
  await page.route('**/api/receipts', (route) => route.abort(), { times: 1 })
  await receipt(page)
  await expect(button(page, retry)).toBeVisible()
  await ledger.restart()
  await page.reload()
  await expect(page.getByRole('alert')).toContainText(/другой базы/i)
  await expect(button(page, retry)).not.toBeVisible()
  await button(page, dismiss).click()
  await expect(button(page, 'Добавить операцию')).toBeEnabled()
  const after = parseReport(await (await request.get('/api/report')).json())
  expect(after.databaseId).not.toBe(before.databaseId)
  expect(after.receipts).toEqual(before.receipts)
  expect(after.sales).toEqual(before.sales)
})

test('Устаревшее намерение без ID нельзя отправить', async ({ page }) => {
  await page.evaluate(() => {
    const body = JSON.stringify({
      date: '2026-12-02',
      productId: '1',
      quantity: '1',
      unitCost: '90000',
    })
    sessionStorage.setItem(
      'expim.pending.legacy',
      JSON.stringify({ key: crypto.randomUUID(), path: 'receipts', body }),
    )
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText(/неизвестной базы/i)
  await expect(button(page, retry)).not.toBeVisible()
  await button(page, dismiss).click()
  await page.reload()
  await expect(button(page, 'Добавить операцию')).toBeEnabled()
  await expect(button(page, dismiss)).not.toBeVisible()
})

test('Отмена ошибочной формы убирает ошибку и оставляет сводку', async ({ page }) => {
  await sale(page, '59,999')
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alert')).not.toBeVisible()
  await expect(page.getByTestId('profit')).toContainText(/1\s*610/)
})

test('Пустые границы ссылки работают как отсутствующие', async ({ page }) => {
  for (const [query, expected] of [
    ['from=&to=2026-12-05', '650'],
    ['from=2026-12-06&to=', '960'],
  ] as const) {
    await page.goto(`/?${query}`)
    await expect(page.getByTestId('profit')).toContainText(expected)
    await expect(page.getByRole('alert')).not.toBeVisible()
    await expect(page).not.toHaveURL(/(from|to)=(&|$)/)
  }
})

test('Уведомление о продаже вне периода содержит вид и дату', async ({ page }) => {
  await period(page, '05')
  await sale(page, '600')
  await expect(page.getByText(/Продажа от 08[.]12[.]2026 .*за пределами периода/i)).toBeVisible()
  await expect(page.getByTestId('profit')).toContainText('650')
})

test('Старая вкладка не может записать операцию в сменившуюся базу', async ({
  page,
  ledger,
  request,
}) => {
  const before = parseReport(await (await request.get('/api/report')).json())
  await ledger.restart()
  const response = page.waitForResponse('**/api/receipts')
  await receipt(page)
  const rejected = await response
  expect(rejected.status()).toBe(409)
  expect(rejected.request().headers()['x-database-id']).toBe(before.databaseId)
  await expect(page.getByRole('alert')).toContainText(/другой базы/i)
  await button(page, dismiss).click()
  const current = parseReport(await (await request.get('/api/report')).json())
  expect(current.databaseId).not.toBe(before.databaseId)
  expect(current.receipts).toEqual(before.receipts)
  await expect(button(page, 'Добавить операцию')).toBeEnabled()
})
