import { expect, test } from '@playwright/test'

const shots = process.env.SHOTS_DIR

const ask = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Ask a question/ })

test('the removed Market list lands in a new chat with the example already typed', async ({ page }) => {
  await page.goto('/market?example=1')
  await expect(page).toHaveURL(/\/\?q=/)
  await expect(ask(page)).toHaveValue(/^Map how these connect: /)
  // Prefilled, not sent: there is still no conversation in the URL.
  await expect(page).toHaveURL(/\/\?q=/)
})

test('the removed Tagging page lands in a new chat with its hint', async ({ page }) => {
  await page.goto('/tagging')
  await expect(page).toHaveURL(/\/\?q=/)
  await expect(ask(page)).toHaveValue('Tag against the taxonomies: attach a file, then ask me to tag its rows')
})

test('every removed screen keeps its old link working as a new chat', async ({ page }) => {
  await page.goto('/search?q=chef')
  await expect(ask(page)).toHaveValue('chef')

  await page.goto('/path?from=nurse&to=midwife')
  await expect(ask(page)).toHaveValue('path from nurse to midwife')

  await page.goto('/next?skill=marketing%20principles')
  await expect(ask(page)).toHaveValue('/successors marketing principles')
})

test('dark mode: the shell, the composer and the canvas', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.theme', 'dark'))
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask about any job or skill')
  if (shots) await page.screenshot({ path: `${shots}/redesign-p1-dark.png`, fullPage: true })

  // Keyboard: skip link first, then the canvas toggle.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
  await page.getByRole('button', { name: 'Toggle canvas' }).click()
  await expect(page.getByTestId('canvas')).toBeVisible()
  await page.waitForTimeout(300)
  if (shots) await page.screenshot({ path: `${shots}/redesign-p1-dark-canvas.png` })
})
