import { test, expect } from './fixture.ts'
import { fits } from './actions.ts'

test('Сводка использует реальные операции PostgreSQL на выбранный день', async ({ page }) => {
  for (const [day, revenue, cost, expenses, profit] of [
    ['05', '3 000', '1 800', '550', '650'],
    ['06', '1 500', '1 000', '300', '200'],
  ] as const) {
    const date = `2026-12-${day}`
    const params = `?from=${date}&to=${date}`
    const response = page.waitForResponse(`**/api/report${params}`)
    await page.goto(`/${params}`)
    expect((await response).status()).toBe(200)
    await expect(page.getByTestId('profit')).toContainText(`${profit} ₽`)
    await expect(page.getByTestId('revenue')).toContainText(`${revenue} ₽`)
    await expect(page.getByTestId('cost')).toContainText(`${cost} ₽`)
    await expect(page.getByTestId('expenses')).toContainText(`${expenses} ₽`)
    await fits(page)
  }
})
