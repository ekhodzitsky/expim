import { test, expect } from './fixture.ts'
import { button, fits } from './actions.ts'

test('Клавиатура открывает диалоги и возвращает фокус после Escape', async ({ page }) => {
  const dialog = page.getByRole('dialog')
  const add = button(page, 'Добавить операцию')
  for (const entry of [page.getByTestId('period'), button(page, 'Прибыль от продаж'), add]) {
    await entry.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(dialog.locator(':focus')).toHaveCount(1)
    if (entry === add) {
      const selling = button(page, 'Продажа')
      await selling.focus()
      await page.keyboard.press('Space')
      await expect(page.getByLabel('Площадка')).toBeVisible()
    }
    await fits(page)
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await expect(entry).toBeFocused()
  }
})

test('Нет запроса для лишних копеек и недопустимой пары площадки', async ({ page }) => {
  const posts: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST') posts.push(req.url())
  })
  await button(page, 'Добавить операцию').click()
  await button(page, 'Продажа').click()
  const product = page.getByRole('combobox', { name: 'Товар' })
  const market = page.getByLabel('Площадка')
  await product.selectOption('1')
  await market.selectOption('WB')
  await product.selectOption('2')
  await expect(market).not.toHaveValue('WB')
  await market.selectOption('Ozon')
  await page.getByLabel('Дата', { exact: true }).fill('2026-12-08')
  await page.getByLabel('Количество').fill('1')
  const price = page.getByLabel(/Цена за штуку/)
  await price.fill('0,105')
  await button(page, 'Сохранить').click()
  await expect(price).toHaveValue('0,105')
  await expect(page.getByRole('dialog')).toContainText(/знак|копе|цифр/)
  await fits(page)
  expect(posts).toHaveLength(0)
})

test('При смене товара нужно выбрать площадку заново', async ({ page }) => {
  await button(page, 'Добавить операцию').click()
  await button(page, 'Продажа').click()
  const product = page.getByRole('combobox', { name: 'Товар' })
  const market = page.getByLabel('Площадка')
  await product.selectOption('1')
  await market.selectOption('Ozon')
  await product.selectOption('2')
  await expect(market).toHaveValue('')
  await expect(market.locator('option[value="Ozon"]')).toHaveCount(1)
})

test('Отчёт передаёт заголовки таблицы и детали операций через доступные имена', async ({
  page,
}) => {
  const efficiency = page.getByRole('table', { name: 'Эффективность' })
  await expect(efficiency.getByRole('columnheader', { name: 'Прибыль', exact: true })).toHaveCount(
    1,
  )
  await expect(efficiency.getByRole('cell', { name: /850\s*₽/ }).first()).toHaveAccessibleName(
    /850\s*₽/,
  )
  const expenses = button(page, /^Расходы Ozon/)
  await expect(expenses).toHaveAccessibleName(/Ozon.*990\s*₽.*18,33\s*%/)
  await expenses.click()
  const sale = page.getByRole('dialog').locator('summary').first()
  await expect(sale).toHaveAccessibleName(/Продажа №4.*05\.12\.2026.*Ozon.*Товар А/)
})
