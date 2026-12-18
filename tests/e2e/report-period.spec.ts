import { button, pauseRequest, period } from './actions.ts'
import { expect, test } from './fixture.ts'

test('Старый отчёт сохраняет свой период, пока загружается новый', async ({ page }) => {
  const { resume } = await pauseRequest(page, '**/api/report?*')

  try {
    await period(page, '05')
    await expect(page.getByTestId('period')).toContainText('Весь период')
    await expect(page.getByTestId('profit')).toContainText(/1\s*610/)
    await expect(page.getByRole('status')).toContainText(/05\.12\.2026.*Весь период/)
    await expect(button(page, 'Добавить операцию')).toBeDisabled()

    await page.getByTestId('period').click()
    await expect(page.getByLabel('Начало периода')).toHaveValue('2026-12-05')
    await expect(page.getByLabel('Конец периода')).toHaveValue('2026-12-05')
    await page.keyboard.press('Escape')
  } finally {
    resume.resolve()
  }

  await expect(page.getByTestId('profit')).toContainText('650')
  await expect(page.getByTestId('period')).toContainText('05.12.2026')
})
