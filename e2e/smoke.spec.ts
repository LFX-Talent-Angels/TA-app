import { expect, test } from '@playwright/test'

test('the shell loads, states taxonomy health once, and Settings is reachable from the profile menu', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask about any job or skill')

  // Health is stated once: the header dot and its count.
  await expect(page.getByTestId('health-chip')).toContainText('5 taxonomies')
  await expect(page.getByTestId('health-chip')).toHaveCount(1)

  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  await expect(page.getByTestId('model-health')).toContainText('mock')
  // No repeated taxonomy list on Settings.
  await expect(page.getByTestId('suite-health')).toHaveCount(0)

  // Ctrl K opens the taxonomy search, not a screen switcher.
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Search taxonomies' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Search taxonomies' })).toBeVisible()
})
