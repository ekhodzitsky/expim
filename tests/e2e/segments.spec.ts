import { parseReport, type Totals } from '@expim/contract'
import type { Page } from '@playwright/test'

import { test, expect } from './fixture.ts'
import { button, fits } from './actions.ts'

// Rubles from the brief, independently grouped by product or marketplace.
const rows = [
  { title: 'Товар А', profit: 850, fees: [450, 150, 250], count: 2 },
  { title: 'Товар Б', profit: 760, fees: [240, 120, 80], count: 1 },
  { title: 'Ozon', profit: 1410, fees: [540, 220, 230], count: 2 },
  { title: 'WB', profit: 200, fees: [150, 50, 100], count: 1 },
]
const fees = ['Комиссии', 'Логистика', 'Реклама']

function rubles(value: number) {
  return `${value.toLocaleString('ru-RU', { useGrouping: 'always' })} ₽`
}

async function checkFees(page: Page, totals: Totals, amounts: number[]) {
  expect([totals.commission, totals.logistics, totals.ads]).toEqual(
    amounts.map((n) => String(n * 100)),
  )
  const dialog = page.getByRole('dialog')
  for (const [index, amount] of amounts.entries()) {
    await expect(
      dialog
        .getByText(`${fees[index]} ${rubles(amount)}`, { exact: true })
        .filter({ visible: true }),
    ).toBeVisible()
  }
  await fits(page)
}

test('Сверка товаров, площадок и расходов с HTTP и исходными суммами', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/report')
  expect(response.status()).toBe(200)
  const report = parseReport(await response.json())
  for (const entry of rows) {
    const product = report.products.find((p) => p.name === entry.title)
    const totals = product
      ? report.byProduct.find((p) => p.productId === product.id)
      : report.byMarket.find((m) => m.market === entry.title)
    if (!totals) throw new Error(`В HTTP нет группы ${entry.title}`)
    expect(totals.profit).toBe(String(entry.profit * 100))
    await button(page, product ? 'По товарам' : 'По площадкам').click()
    const row = page.locator('tbody tr').filter({ hasText: entry.title })
    await expect(row.locator('[data-label="Прибыль"]')).toContainText(rubles(entry.profit))
    await row.getByRole('button').click()
    await checkFees(page, totals, entry.fees)
    await expect(page.getByRole('dialog').locator('summary')).toHaveCount(entry.count)
    await page.keyboard.press('Escape')
  }
  await button(page, 'Расходы').click()
  await checkFees(page, report.totals, [690, 270, 330])
  await expect(page.getByRole('dialog').locator('summary')).toHaveCount(3)
})
