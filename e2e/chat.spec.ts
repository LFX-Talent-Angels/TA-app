import { expect, test } from '@playwright/test'

const shots = process.env.SHOTS_DIR

test('chat answers, shows node chips, and resolves an ambiguous match with the picker', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /One name, all five taxonomies/ }).click()

  // The card only prefills; it does not send.
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  await expect(ask).toHaveValue('chef')
  await ask.press('Enter')

  const log = page.getByRole('log', { name: 'Conversation' })
  await expect(log).toContainText('ESCO: chef')
  await expect(log.getByText(/^From .*ESCO/).first()).toBeVisible()
  await expect(log.getByRole('button', { name: /^chef Occupation/ })).toBeVisible()
  await expect(log.getByTestId('suite-results').getByText('No match', { exact: true })).toBeVisible()

  await expect(log.getByText('Choose one above, or type its number.')).toBeVisible()
  const picker = log.getByRole('group', { name: /Which one do you mean\? BLS/ })
  await expect(picker).toBeVisible()
  if (shots) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${shots}/chat.png` })
  }
  await picker.getByRole('button', { name: /^Chefs and Head Cooks/ }).click()

  await expect(log.getByText('Chefs and Head Cooks (BLS)')).toBeVisible()
  await expect(log).toContainText('BLS: Chefs and Head Cooks (Occupation, confidence 100%)')
  // The first turn names the conversation in the URL.
  await expect(page).toHaveURL(/\/c\/mock-session$/)
})

test('a graph turn says where it came from, with no pipeline jargon', async ({ page }) => {
  await page.goto('/')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  await ask.fill('/map use object-oriented programming')
  await ask.press('Enter')

  const log = page.getByRole('log', { name: 'Conversation' })
  await expect(log.getByText('From ESCO', { exact: true })).toBeVisible()
  await expect(log).not.toContainText('no model call')
  await expect(log).not.toContainText('Files on the server')
  // /v1/chat reports no usage for a slash command, so there is no ? to open.
  await expect(log.getByRole('button', { name: 'Usage for this answer' })).toHaveCount(0)

  await ask.fill('chef')
  await ask.press('Enter')
  await log.getByRole('button', { name: 'Usage for this answer' }).click()
  await expect(page.getByRole('dialog')).toContainText('graph queries')
})

test.describe('narrow window', () => {
  test.use({ viewport: { width: 760, height: 900 } })

  test('the conversation is a sheet over the canvas', async ({ page }) => {
    await page.goto('/')
    const ask = page.getByRole('combobox', { name: /Ask a question/ })
    await ask.fill('/map use object-oriented programming')
    await ask.press('Enter')

    // The map opens and the conversation slides away.
    await expect(page.getByTestId('canvas')).toBeVisible()
    await expect(ask).toBeHidden()
    await page.getByRole('button', { name: 'Chat', exact: true }).click()
    await expect(ask).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(ask).toBeHidden()
    await expect(page.getByRole('button', { name: 'Chat', exact: true })).toBeFocused()
  })
})
