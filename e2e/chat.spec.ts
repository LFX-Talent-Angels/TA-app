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
  await expect(log.getByText('From the graph').first()).toBeVisible()
  await expect(log.getByRole('button', { name: /^chef Occupation/ })).toBeVisible()
  await expect(log.getByTestId('suite-results').getByText('No match', { exact: true })).toBeVisible()

  await expect(log.getByText('Pick by typing its number')).toBeVisible()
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
