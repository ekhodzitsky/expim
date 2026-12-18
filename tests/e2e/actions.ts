import { expect, type Page, type Route } from '@playwright/test'

export function button(page: Page, name: string | RegExp) {
  return page.getByRole('button', { name, exact: true })
}

export async function period(page: Page, from: string, to = from) {
  await page.getByTestId('period').click()
  await page.getByLabel('Начало периода').fill(`2026-12-${from}`)
  await page.getByLabel('Конец периода').fill(`2026-12-${to}`)
  await button(page, 'Применить').click()
}

export async function receipt(page: Page) {
  await button(page, 'Добавить операцию').click()
  await page.getByLabel('Дата', { exact: true }).fill('2026-12-02')
  await page.getByRole('combobox', { name: 'Товар' }).selectOption('1')
  await page.getByLabel('Количество').fill('1')
  await page.getByLabel(/Цена за штуку/).fill('900')
  await button(page, 'Сохранить').click()
}

export async function sale(page: Page, price: string, product = '2') {
  await button(page, 'Добавить операцию').click()
  await button(page, 'Продажа').click()
  await page.getByLabel('Дата', { exact: true }).fill(product === '1' ? '2026-12-04' : '2026-12-08')
  await page.getByRole('combobox', { name: 'Товар' }).selectOption(product)
  await page.getByLabel('Площадка').selectOption('Ozon')
  await page.getByLabel('Количество').fill(product === '1' ? '2' : '1')
  await page.getByLabel(/Цена за штуку/).fill(price)
  await page.getByLabel(/Комиссия/).fill(price === '599,90' ? '0,10' : '0')
  await page.getByLabel(/Логистика/).fill('0')
  await page.getByLabel(/Реклама/).fill('0')
  await button(page, 'Сохранить').click()
}

export async function fits(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0)
}

export async function pauseRequest(
  page: Page,
  pattern: string,
  handle?: (route: Route, resume: Promise<void>) => Promise<void>,
) {
  const started = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  await page.route(
    pattern,
    async (route) => {
      started.resolve()
      if (handle) await handle(route, resume.promise)
      else {
        await resume.promise
        await route.continue()
      }
    },
    { times: 1 },
  )
  return { started, resume }
}
