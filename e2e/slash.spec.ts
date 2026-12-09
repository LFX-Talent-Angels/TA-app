import { expect, test } from '@playwright/test'

const shots = process.env.SHOTS_DIR

test('slash popup suggests a command, completes it, and a /map runs inline', async ({ page }) => {
  await page.goto('/chat')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  await ask.fill('/ma')
  const list = page.getByRole('listbox', { name: 'Commands' })
  await expect(list.getByRole('option', { name: /\/map/ })).toBeVisible()
  await expect(list.getByRole('option', { name: /\/successors/ })).toHaveCount(0)
  if (shots) await page.screenshot({ path: `${shots}/chat-slash.png` })

  await ask.press('Enter') // completes, does not send
  await expect(ask).toHaveValue('/map ')
  await expect(page.getByTestId('slash-hint')).toContainText('NAME')

  await ask.fill('/map use object-oriented programming --depth 2 --breadth 4')
  await ask.press('Enter')
  const out = page.getByTestId('chat-output')
  await expect(out.locator('canvas').first()).toBeVisible()
  await expect(out.getByRole('link', { name: 'Open in Map' })).toBeVisible()
  await expect(out).toContainText('map.json')
})

test('Esc closes the popup, arrows move, Tab completes', async ({ page }) => {
  await page.goto('/chat')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  await ask.fill('/')
  const list = page.getByRole('listbox', { name: 'Commands' })
  await expect(list).toBeVisible()
  await ask.press('ArrowDown')
  await expect(list.getByRole('option', { selected: true })).toContainText('/model')
  await ask.press('Escape')
  await expect(list).toHaveCount(0)
  await ask.fill('/ro')
  await ask.press('Tab')
  await expect(ask).toHaveValue('/roadmap ')
})

test('/help is rendered as markdown, and /model opens the model dialog', async ({ page }) => {
  await page.goto('/chat')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  await ask.fill('/help')
  await ask.press('Enter')
  await expect(page.getByRole('log').getByText('Commands', { exact: true })).toBeVisible()
  await expect(page.getByRole('log').locator('li code', { hasText: '/map' }).first()).toBeVisible()

  await ask.fill('/model')
  await ask.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Pick a model' })).toBeVisible()
  await expect(page.getByLabel('Provider')).toBeVisible()
})

test('model settings: key is write-only; test, save and revert work', async ({ page }) => {
  await page.goto('/settings')
  await expect(page.getByLabel('Provider')).toHaveValue('azure_ai')
  await expect(page.getByTestId('key-status')).toContainText('A key is set')
  await expect(page.getByLabel('API key')).toHaveAttribute('type', 'password')
  await expect(page.getByLabel('API key')).toHaveValue('')

  await page.getByLabel('Provider').selectOption('openai')
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue('openai/gpt-4o-mini')
  await page.getByLabel('API key').fill('sk-test-not-a-real-key')
  await page.getByRole('button', { name: 'Test' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Works' })).toBeVisible()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  await expect(page.getByLabel('API key')).toHaveValue('')
  await expect(page.locator('body')).not.toContainText('sk-test-not-a-real-key')
  if (shots) await page.screenshot({ path: `${shots}/settings-model.png`, fullPage: true })

  await page.getByRole('button', { name: 'Revert to .env' }).click()
  await expect(page.getByLabel('Provider')).toHaveValue('azure_ai')
})
