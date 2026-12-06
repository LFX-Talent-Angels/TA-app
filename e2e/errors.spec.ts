import { expect, test, type Page } from '@playwright/test'

// Every panel that asks the server for something says when it fails, and offers a way again.

const ask = (page: Page) => page.getByRole('combobox', { name: /Ask a question/ })
const canvas = (page: Page) => page.getByTestId('canvas')
const fail = (page: Page, path: string) => page.evaluate((p) => localStorage.setItem('ta.mockFail', p), path)

async function send(page: Page, text: string) {
  await ask(page).fill(text)
  await page.keyboard.press('Enter')
}

test('a failed chat turn offers Retry', async ({ page }) => {
  await page.goto('/')
  await expect(ask(page)).toBeVisible()
  await fail(page, '/v1/chat')
  await send(page, 'chef')
  const alert = page.getByRole('log').getByRole('alert')
  await expect(alert).toContainText('The server failed')
  await page.evaluate(() => localStorage.removeItem('ta.mockFail'))
  await alert.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByTestId('suite-results')).toBeVisible()
})

test('a failed market re-run offers Retry', async ({ page }) => {
  await page.goto('/')
  await send(page, 'connect these: SQL, Python, statistics')
  await expect(canvas(page).getByRole('heading', { name: 'Unexpected connections' })).toBeVisible()
  await fail(page, '/v1/capabilities/discover')
  await canvas(page).getByRole('button', { name: 'Scope' }).click()
  await page.getByRole('form', { name: 'Re-run market list' }).getByRole('button', { name: 'Re-run' }).click()
  await expect(canvas(page).getByRole('alert')).toContainText('The server failed')
  await page.evaluate(() => localStorage.removeItem('ta.mockFail'))
  await canvas(page).getByRole('alert').getByRole('button', { name: 'Retry' }).click()
  await expect(canvas(page).getByTestId('delta')).toBeVisible()
})

test('a failed node card and a failed tag table offer Retry', async ({ page }) => {
  await page.goto('/')
  await send(page, 'chef')
  await fail(page, '/v1/capabilities/map')
  await page.getByTestId('suite-results').getByRole('button').filter({ hasText: '·' }).first().click()
  await expect(canvas(page).getByRole('alert')).toContainText('The server failed')
  await expect(canvas(page).getByRole('button', { name: 'Retry' })).toBeVisible()

  await fail(page, '/v1/tag/projects/')
  await page.getByTestId('attach-input').setInputFiles({ name: 'curriculum.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') })
  await page.getByTestId('attachment').getByRole('button', { name: 'Tag against taxonomies' }).click()
  await expect(canvas(page).getByRole('alert')).toContainText('The server failed')
  // The sample job ending would read the table again by itself: wait for that first.
  await page.waitForTimeout(7000)
  await expect(canvas(page).getByRole('alert')).toContainText('The server failed')
  await page.evaluate(() => localStorage.removeItem('ta.mockFail'))
  await canvas(page).getByRole('alert').getByRole('button', { name: 'Retry' }).click()
  await expect(canvas(page).getByRole('alert')).toHaveCount(0)
})

test('a failed map Expand says so, keeps the map, and works on the next try', async ({ page }) => {
  await page.goto('/')
  await send(page, '/map use object-oriented programming')
  const counts = canvas(page).getByTestId('graph-counts')
  await expect(counts).toContainText('21 nodes')
  await canvas(page).getByRole('button', { name: 'Nodes', exact: true }).click()
  await canvas(page).getByRole('listbox', { name: 'Nodes' }).getByRole('option').nth(0).click()
  const panel = canvas(page).getByRole('complementary', { name: 'Selected node' })
  await fail(page, '/v1/capabilities/map')
  await panel.getByRole('button', { name: 'Expand from here' }).click()
  await expect(canvas(page)).toContainText('Try Expand again.')
  await expect(counts).toContainText('21 nodes')
  await page.evaluate(() => localStorage.removeItem('ta.mockFail'))
  await panel.getByRole('button', { name: 'Expand from here' }).click()
  await expect(counts).toContainText('24 nodes')
})
