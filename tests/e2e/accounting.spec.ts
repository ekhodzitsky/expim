import { parseReport } from '@expim/contract'

import { test, expect } from './fixture.ts'
import { button, fits, period, receipt, sale } from './actions.ts'

test('От общей прибыли до закупочных партий А за 05.12', async ({ page }) => {
  await expect(page.getByTestId('revenue')).toContainText(/6\s*900/)
  await expect(page.getByTestId('expenses')).toContainText(/1\s*290/)
  await expect(page.getByTestId('stock')).toContainText(/2\s*800/)
  await expect(page.getByTestId('cost')).toContainText(/4\s*000/)
  await fits(page)
  await period(page, '05')
  await expect(page.getByTestId('profit')).toContainText('650')
  await expect(page.getByTestId('stock')).toContainText(/5\s*000/)
  await button(page, /Прибыль от продаж/).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Продажа №4', { exact: false }).first().click()
  await expect(dialog.getByText('01.12.2026')).toBeVisible()
  await expect(dialog.getByText('03.12.2026')).toBeVisible()
  await expect(dialog).toContainText('800')
  await expect(dialog).toContainText(/1\s*000/)
  await fits(page)
  await page.keyboard.press('Escape')
  await period(page, '06')
  await expect(page.getByTestId('profit')).toContainText('200')
  await expect(page.getByTestId('stock')).toContainText(/4\s*000/)
})

test('Нет продаж, но начальный запас и поступление Б учтены', async ({ page }) => {
  await period(page, '04')
  await expect(page.getByTestId('stock')).toContainText(/6\s*800/)
  await expect(page.getByTestId('profit')).toHaveText('0 ₽')
  await fits(page)
  await button(page, 'Операции').click()
  await expect(page.getByText(/Товар Б/).first()).toBeVisible()
  await fits(page)
})

test('Приход вне периода пересчитывает прибыль внутри периода', async ({ page }) => {
  await period(page, '05', '07')
  await receipt(page)
  await expect(page.getByTestId('profit')).toContainText(/1\s*710/)
  await expect(page.getByTestId('stock')).toContainText(/3\s*800/)
  await expect(
    page.getByText(/Поступление от 02[.]12[.]2026 .*за пределами периода/i).first(),
  ).toBeVisible()
  await button(page, 'Операции').click()
  await expect(page.getByText('Поступлений за период нет')).toBeVisible()
})

test('Продажа с копейками даёт убыток 20 копеек', async ({ page }) => {
  await sale(page, '599,90')
  await expect(page.getByTestId('profit')).toContainText(/1\s*609,80/)
  await expect(page.getByTestId('stock')).toContainText(/2\s*200/)
  await period(page, '08')
  await expect(page.getByTestId('profit')).toContainText(/[−-]\s*0,20/)
  await fits(page)
})

test('Себестоимость без расходов увеличивает выручку, прибыль прежняя', async ({
  page,
  request,
}) => {
  await sale(page, '600')
  await expect(page.getByTestId('revenue')).toContainText(/7\s*500/)
  await expect(page.getByTestId('profit')).toContainText(/1\s*610/)
  await expect(page.getByTestId('stock')).toContainText(/2\s*200/)
  const report = parseReport(await (await request.get('/api/report')).json())
  expect(report.sales).toHaveLength(4)
})

test('Отказ в старой продаже сохраняет ввод и историю', async ({ page, request }) => {
  const before = parseReport(await (await request.get('/api/report')).json())
  const failure = page.waitForResponse('**/api/sales')
  await sale(page, '1500', '1')
  expect((await failure).status()).toBe(409)
  await expect(page.getByRole('dialog')).toContainText(/06\.12/)
  await expect(page.getByLabel('Количество')).toHaveValue('2')
  await fits(page)
  expect(await (await request.get('/api/report')).json()).toEqual(before)
})

test('Escape после отказа сохраняет черновик для исправления', async ({ page }) => {
  const failure = page.waitForResponse('**/api/sales')
  await sale(page, '1500', '1')
  expect((await failure).status()).toBe(409)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await button(page, 'Исправить операцию').click()
  await expect(page.getByRole('dialog')).toContainText(/06\.12/)
  await expect(page.getByLabel('Количество')).toHaveValue('2')
  await expect(page.getByLabel('Площадка')).toHaveValue('Ozon')
})

test('Расходы по площадке и открытые партии в отчёте', async ({ page }) => {
  const details = page.getByRole('dialog')
  await button(page, /^Расходы Ozon/).click()
  for (const amount of ['540 ₽', '220 ₽', '230 ₽']) {
    await expect(details.getByText(amount, { exact: true })).toBeVisible()
  }
  await expect(details.locator('summary')).toHaveCount(2)
  await fits(page)
  await page.keyboard.press('Escape')
  await button(page, 'Раскрыть остатки').click()
  await expect(details.getByText('Партия №2')).toBeVisible()
  await expect(details.getByText('Партия №3')).toBeVisible()
  await expect(details.getByText('3 шт. × 600 ₽')).toBeVisible()
  await fits(page)
})

test('Некорректный диапазон не меняет отчёт, сброс возвращает исходные итоги', async ({ page }) => {
  await period(page, '06')
  await expect(page.getByTestId('profit')).toContainText('200')
  await page.getByTestId('period').click()
  await page.getByLabel('Начало периода').fill('2026-12-07')
  await expect(button(page, 'Применить')).toBeDisabled()
  await expect(page.getByRole('alert')).toContainText(/раньше/)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('profit')).toContainText('200')
  await page.getByTestId('period').click()
  await button(page, 'Сбросить').click()
  await expect(page.getByTestId('profit')).toContainText(/1\s*610/)
})
