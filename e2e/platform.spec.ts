import { expect, test } from '@playwright/test'

const shots = process.env.SHOTS_DIR

test('Market list: run, pick, re-run shows the delta, and export is offered', async ({ page }) => {
  await page.goto('/market?example=1')
  await expect(page.getByLabel('Your list, one item per line')).toHaveValue(/web developer\ndata analyst/)
  await page.getByRole('button', { name: 'Map my list' }).click()

  await expect(page.getByLabel('Summary')).toContainText('Connectors')
  await expect(page.getByRole('button', { name: 'Download JSON' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeVisible()
  await expect(page.getByRole('table')).toContainText('data analyst')

  const unclear = page.getByRole('region', { name: 'Unclear items' })
  await unclear.getByText('data analyst').first().click()
  await unclear.getByRole('group', { name: /SFIA for data analyst/ }).getByRole('button').first().click()
  await page.getByRole('button', { name: 'Re-run with 1 pick' }).click()

  await expect(page.getByTestId('delta')).toContainText('links 3 → 4')
  await expect(page.getByTestId('delta')).toContainText('connectors 10 → 17')
  await page.getByRole('tab', { name: 'Graph' }).click()
  await expect(page.getByTestId('graph-counts')).toContainText('Showing your items')
  await expect(page.locator('canvas').first()).toBeVisible()
  await page.waitForTimeout(400)
  if (shots) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${shots}/market.png`, fullPage: true })
  }
})

test('Tagging: start, progress, then the summary', async ({ page }) => {
  await page.goto('/tagging')
  await page.getByLabel('Project folder').fill('uca-curriculum')
  await page.getByRole('button', { name: 'Start tagging' }).click()
  await expect(page.getByTestId('job-status')).toHaveText('running')
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expect(page).toHaveURL(/job=mock-job-1/)
  if (shots) await page.screenshot({ path: `${shots}/tagging.png`, fullPage: true })
  await expect(page.getByTestId('job-status')).toHaveText('done', { timeout: 10_000 })
  const result = page.getByRole('region', { name: 'Result' })
  await expect(result).toContainText('Summary for uca-curriculum')
  await expect(result.getByRole('table')).toContainText('ESCO')
  await expect(result).toContainText('tagged.xlsx')
  await expect(result).not.toContainText('/srv/ta')
})

test('Landing cards open screens with their example filled in', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /Compare web developer and software developer/ }).click()
  await expect(page).toHaveURL(/\/chat\?q=/)
  await expect(page.getByLabel('Ask a question')).toHaveValue('compare web developer and software developer in ESCO')

  await page.goto('/')
  await page.getByRole('link', { name: /Your market list/ }).click()
  await expect(page.getByLabel('Your list, one item per line')).toHaveValue(/SQL/)

  await page.goto('/')
  await page.getByRole('link', { name: /Map object-oriented programming/ }).click()
  await expect(page.getByTestId('graph-counts')).toContainText('21 nodes')

  await page.goto('/')
  if (shots) await page.screenshot({ path: `${shots}/landing.png`, fullPage: true })
})

test('dark mode: landing and map', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.theme', 'dark'))
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/dark/)
  if (shots) await page.screenshot({ path: `${shots}/landing-dark.png`, fullPage: true })
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused()
  await page.goto('/map?start=object-oriented%20programming')
  await expect(page.getByTestId('graph-counts')).toContainText('21 nodes')
  await page.waitForTimeout(500)
  if (shots) await page.screenshot({ path: `${shots}/map-dark.png`, fullPage: true })
})
