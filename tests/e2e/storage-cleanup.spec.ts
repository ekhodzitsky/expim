import type { Page } from '@playwright/test'

import { CLEARED_INTENT, STORAGE } from '../../apps/web/src/constants.ts'

import { button, receipt } from './actions.ts'
import { expect, test } from './fixture.ts'

async function blockCleanup(page: Page, blockReplacement: boolean) {
  await page.evaluate(
    ({ pending, cleared, blockReplacement }) => {
      const removeItem = Storage.prototype.removeItem
      const setItem = Storage.prototype.setItem
      Storage.prototype.removeItem = function (key) {
        if (key === pending) throw new DOMException('Storage removal blocked', 'SecurityError')
        return removeItem.call(this, key)
      }
      Storage.prototype.setItem = function (key, value) {
        if (blockReplacement && key === pending && value === cleared)
          throw new DOMException('Storage replacement blocked', 'SecurityError')
        return setItem.call(this, key, value)
      }
    },
    { pending: STORAGE.pending, cleared: CLEARED_INTENT, blockReplacement },
  )
}

async function expectSaved(page: Page) {
  const post = page.waitForResponse('**/api/receipts')
  await receipt(page)
  expect((await post).status()).toBe(201)
  await expect(page.getByText('Поступление от 02.12.2026 сохранено')).toBeVisible()
  await expect(button(page, 'Повторить отправку')).not.toBeVisible()
}

test('Подтверждённое поступление не восстанавливается после ошибки удаления записи отправки', async ({
  page,
}) => {
  await blockCleanup(page, false)
  await expectSaved(page)
  await page.reload()
  await expect(button(page, 'Повторить отправку')).not.toBeVisible()
  await expect(button(page, 'Добавить операцию')).toBeEnabled()
})

test('Успех остаётся подтверждённым, даже если хранилище запрещает всю очистку', async ({
  page,
}) => {
  await blockCleanup(page, true)
  await expectSaved(page)
  const pending = await page.evaluate((key) => sessionStorage.getItem(key), STORAGE.pending)
  expect(pending).toBeTruthy()
  expect(pending).not.toBe(CLEARED_INTENT)
})

test('Неудачное снятие напоминания показывает ошибку и оставляет блокировку', async ({ page }) => {
  await page.evaluate((key) => sessionStorage.setItem(key, '{'), STORAGE.pending)
  await page.reload()
  await blockCleanup(page, true)
  await button(page, 'Снять отправку').click()
  await expect(page.getByText(/Не удалось снять напоминание/)).toBeVisible()
  await expect(button(page, 'Добавить операцию')).toBeDisabled()
})
