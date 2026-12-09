import { expect, test } from '@playwright/test'

const shots = process.env.SHOTS_DIR

test('Ctrl K searches the taxonomies and opens a node card', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search or jump to' }).fill('chef')
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/BLS · Several matches/)).toBeVisible()
  await expect(dialog.getByText(/SFIA · No match/)).toBeVisible()
  await dialog.getByRole('option', { name: /Chefs and Head Cooks/ }).click()

  await expect(page).toHaveURL(/\/node\/bls%3Aoccupation%3A35-1011$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Chefs and Head Cooks' })).toBeVisible()
  await expect(page.getByText('Median annual wage')).toBeVisible()
  await expect(page.getByText(/\(BLS, May 2025\)/).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Direct links' }).getByRole('link').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open on map' })).toHaveAttribute('href', '/map?start=bls%3Aoccupation%3A35-1011')
  if (shots) await page.screenshot({ path: `${shots}/node.png`, fullPage: true })
})
