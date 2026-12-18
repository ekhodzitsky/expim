import { test, expect } from './fixture.ts'
import { button, pauseRequest, period, receipt, sale } from './actions.ts'

for (const [status, kind] of [
  [201, 'receipt'],
  [202, 'sale'],
] as const) {
  test(`Неожиданный ответ ${status} ${kind} сохраняет ключ продажи`, async ({ page }) => {
    const post = '**/api/sales'
    await page.route(post, (route) => route.fulfill({ status, json: { kind, id: '1' } }), {
      times: 1,
    })
    const first = page.waitForRequest(post)
    await sale(page, '600')
    const retry = button(page, 'Повторить отправку')
    await expect(retry).toBeVisible()
    await page.reload()
    const second = page.waitForRequest(post)
    await retry.click()
    const key = (await first).headers()['idempotency-key']
    expect(key).toBeTruthy()
    expect((await second).headers()['idempotency-key']).toBe(key)
    await expect(page.getByText('Продажа от 08.12.2026 сохранена')).toBeVisible()
  })
}

test('Повреждённая отправка требует явного снятия после сверки', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('expim.pending', '{'))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Проверьте журнал')
  await expect(button(page, 'Повторить отправку')).not.toBeVisible()
  const add = button(page, 'Добавить операцию')
  await expect(add).toBeDisabled()
  await button(page, 'Снять отправку').click()
  await page.reload()
  await expect(add).toBeEnabled()
})

for (const action of ['Добавить операцию', 'Повторить отправку'] as const) {
  test(`${action} нельзя по старому снимку при смене периода`, async ({ page }) => {
    const target = button(page, action)
    if (action === 'Повторить отправку') {
      await page.route('**/api/sales', (route) => route.abort(), { times: 1 })
      await sale(page, '600')
      await expect(target).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).not.toBeVisible()
    }
    await expect(target).toBeEnabled()
    const { started, resume } = await pauseRequest(page, '**/api/report*')
    await period(page, '05')
    await started.promise
    try {
      await expect(target).toBeDisabled()
    } finally {
      resume.resolve()
    }
    await expect(target).toBeEnabled()
  })
}

for (const [status, code] of [
  [408, 'timeout'],
  [422, 'key_conflict'],
  [409, 'unexpected'],
  [409, 'insufficient_stock'],
] as const) {
  test(`Ответ ${status} ${code} после фиксации сохраняет тот же ключ`, async ({ page }) => {
    const post = '**/api/sales'
    await page.route(
      post,
      async (route) => {
        const confirmed = await route.fetch()
        expect(confirmed.status()).toBe(201)
        await route.fulfill({ status, json: { code, message: 'Неизвестный ответ' } })
      },
      { times: 1 },
    )
    const first = page.waitForRequest(post)
    await sale(page, '600')
    const retry = button(page, 'Повторить отправку')
    await expect(retry).toBeVisible()
    await page.reload()
    const replay = page.waitForResponse(post)
    await retry.click()
    const response = await replay
    expect(response.status()).toBe(200)
    expect(response.request().headers()['idempotency-key']).toBe(
      (await first).headers()['idempotency-key'],
    )
    await expect(page.getByText('Продажа от 08.12.2026 сохранена')).toBeVisible()
  })
}

test('Смена вида операции сохраняет введённые расходы', async ({ page }) => {
  await button(page, 'Добавить операцию').click()
  await button(page, 'Продажа').click()
  await page.getByLabel('Площадка').selectOption('WB')
  const fees = [
    [/Комиссия/, '15,50'],
    [/Логистика/, '42'],
    [/Реклама/, '0,03'],
  ] as const
  for (const [name, value] of fees) await page.getByLabel(name).fill(value)
  await button(page, 'Поступление').click()
  await button(page, 'Продажа').click()
  await expect(page.getByLabel('Площадка')).toHaveValue('WB')
  for (const [name, value] of fees) await expect(page.getByLabel(name)).toHaveValue(value)
})

test('Отклонённый товар получает фокус и описание ошибки', async ({ page }) => {
  const message = 'Проверьте выбранный товар'
  await page.route('**/api/receipts', (route) =>
    route.fulfill({
      status: 422,
      json: { code: 'invalid_field', field: 'productId', message },
    }),
  )
  await receipt(page)
  const product = page.getByRole('combobox', { name: 'Товар' })
  await expect(product).toBeFocused()
  await expect(product).toHaveAttribute('aria-invalid', 'true')
  await expect(product).toHaveAccessibleDescription(message)
  await expect(page.getByLabel(/Цена за штуку/)).toHaveValue('900')
})

test('Поступление не может получить отказ из-за нехватки товара', async ({ page }) => {
  const post = '**/api/receipts'
  await page.route(
    post,
    async (route) => {
      const committed = await route.fetch()
      expect(committed.status()).toBe(201)
      await route.fulfill({
        status: 409,
        json: { code: 'insufficient_stock', date: '2026-12-06', shortage: '1', message: 'Дефицит' },
      })
    },
    { times: 1 },
  )
  const original = page.waitForRequest(post)
  const firstResponse = page.waitForResponse(post)
  await receipt(page)
  expect((await firstResponse).status()).toBe(409)
  const retry = button(page, 'Повторить отправку')
  await expect(retry).toBeVisible()
  const replay = page.waitForResponse(post)
  await retry.click()
  const response = await replay
  expect(response.status()).toBe(200)
  expect(response.request().headers()['idempotency-key']).toBe(
    (await original).headers()['idempotency-key'],
  )
})
