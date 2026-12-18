import type { Page } from '@playwright/test'

import { test, expect } from './fixture.ts'
import { button, pauseRequest, period, receipt, sale } from './actions.ts'

test('Поздний отказ оставляет выбранные даты в открытом фильтре', async ({ page }) => {
  const { started, resume } = await pauseRequest(page, '**/api/sales')

  try {
    await sale(page, '1500', '1')
    await started.promise
    await page.keyboard.press('Escape')
    await page.getByTestId('period').click()
    await page.getByLabel('Начало периода').fill('2026-12-05')
    await page.getByLabel('Конец периода').fill('2026-12-05')
    const response = page.waitForResponse('**/api/sales')
    resume.resolve()
    expect((await response).status()).toBe(409)
    await expect(page.getByLabel('Начало периода')).toHaveValue('2026-12-05')
    await button(page, 'Применить').click()
    await expect(page.getByTestId('profit')).toContainText('650')
    await button(page, 'Исправить операцию').click()
    const dialog = page.getByRole('dialog', { name: 'Добавить операцию' })
    await expect(dialog.getByRole('alert')).toContainText('не хватает')
    await expect(dialog.getByLabel('Количество')).toHaveValue('2')
  } finally {
    resume.resolve()
  }
})

test('Смена базы во время записи сохраняет открытый фильтр', async ({ page, ledger }) => {
  const { started, resume } = await pauseRequest(page, '**/api/receipts')

  try {
    await receipt(page)
    await started.promise
    await page.keyboard.press('Escape')
    await page.getByTestId('period').click()
    await page.getByLabel('Начало периода').fill('2026-12-05')
    await ledger.restart()
    const response = page.waitForResponse('**/api/receipts')
    const report = page.waitForResponse('**/api/report*')
    resume.resolve()
    expect((await response).status()).toBe(409)
    expect((await report).status()).toBe(200)
    await expect(page.getByLabel('Начало периода')).toHaveValue('2026-12-05')
    await button(page, 'Применить').click()
    await expect(page.getByTestId('period')).toContainText('05.12')
    await expect(page.getByRole('alert')).toContainText('другой базы')
  } finally {
    resume.resolve()
  }
})

test('После подтверждения записи фокус остаётся в основном содержимом', async ({ page }) => {
  await receipt(page)
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(button(page, 'Добавить операцию')).toBeEnabled()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

async function createDetachedRejection(page: Page) {
  const { started, resume } = await pauseRequest(page, '**/api/sales')
  try {
    await sale(page, '1500', '1')
    await started.promise
    await page.keyboard.press('Escape')
    resume.resolve()
    await expect(button(page, 'Исправить операцию')).toBeVisible()
  } finally {
    resume.resolve()
  }
}

test('Черновик отказа не переносится после обновления с другой базой', async ({ page, ledger }) => {
  await createDetachedRejection(page)
  const { started, resume } = await pauseRequest(page, '**/api/report*')
  const repair = button(page, 'Исправить операцию')
  try {
    await period(page, '05')
    await started.promise
    await expect(repair).toBeDisabled()
    await ledger.restart()
    resume.resolve()
    await expect(page.getByTestId('profit')).toContainText('650')
    await expect(repair).toHaveCount(0)
    await button(page, 'Добавить операцию').click()
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0)
  } finally {
    resume.resolve()
  }
})
