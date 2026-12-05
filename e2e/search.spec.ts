import { expect, test } from '@playwright/test'

const shots = process.env.SHOTS_DIR

test('Ctrl K searches the taxonomies and opens a node card', async ({ page }) => {
  await page.goto('/')
  // The shortcut only exists once the shell has mounted.
  await expect(page.getByRole('button', { name: 'Search taxonomies' })).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search taxonomies' }).fill('chef')
  await page.keyboard.press('Enter')

  const dialog = page.getByRole('dialog', { name: 'Search taxonomies' })
  await expect(dialog.getByText(/BLS · Several matches/)).toBeVisible()
  await expect(dialog.getByText(/SFIA · No match/)).toBeVisible()
  await dialog.getByRole('option', { name: /Chefs and Head Cooks/ }).click()

  // A result opens as a canvas tab; the conversation stays where it was.
  await expect(page).toHaveURL(/\/$/)
  const canvas = page.getByTestId('canvas')
  await expect(canvas.getByRole('heading', { name: 'Chefs and Head Cooks' })).toBeVisible()
  await expect(canvas.getByRole('region', { name: 'Direct links' }).getByRole('button').first()).toBeVisible()
})

test('the node page still works as a deep link', async ({ page }) => {
  await page.goto('/node/bls%3Aoccupation%3A35-1011')
  await expect(page.getByRole('heading', { level: 1, name: 'Chefs and Head Cooks' })).toBeVisible()
  await expect(page.getByText(/\(BLS, May 2025\)/).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Map in chat' })).toHaveAttribute('href', /^\/\?q=%2Fmap%20/)
  if (shots) await page.screenshot({ path: `${shots}/node.png`, fullPage: true })
})
