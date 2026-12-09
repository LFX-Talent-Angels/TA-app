import { expect, test } from '@playwright/test'

test('shell loads and Settings shows health in mock mode', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Find your way')
  await expect(page.getByTestId('health-chip')).toContainText('5/5 taxonomies')
  await expect(page.getByTestId('health-chip')).toContainText('sample data')

  await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  await expect(page.getByTestId('suite-health').getByRole('listitem')).toHaveCount(5)
  await expect(page.getByTestId('suite-health')).toContainText('esco: connected')
  await expect(page.getByTestId('model-health')).toContainText('mock')

  await page.keyboard.press('Control+k')
  await page.getByRole('option', { name: 'Map' }).click()
  await expect(page).toHaveURL(/\/map$/)
})
