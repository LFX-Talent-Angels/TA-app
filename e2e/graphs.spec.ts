import { expect, test } from '@playwright/test'

// Phase 1 removed Map, What comes next and Path from navigation: their old links now land in a
// new chat with the equivalent command typed. The page components stay for phase 2, so these
// tests stay here, skipped, instead of being deleted.
test.skip(true, 'Map, What comes next and Path are not routed until phase 2.')

const shots = process.env.SHOTS_DIR

test('Map draws a canvas, and Expand adds nodes', async ({ page }) => {
  await page.goto('/map')
  await page.getByLabel('Start', { exact: true }).fill('object-oriented programming')
  await page.getByRole('button', { name: 'Show map' }).click()

  await expect(page.getByTestId('graph-counts')).toContainText('21 nodes')
  await expect(page.locator('canvas').first()).toBeVisible()
  await page.waitForTimeout(500)
  if (shots) await page.screenshot({ path: `${shots}/map.png`, fullPage: true })

  // Keyboard path: the list view selects a node, the panel expands it.
  await page.getByText(/List view/).click()
  await page.getByRole('region', { name: 'Nodes' }).getByRole('button').first().click()
  await expect(page.getByRole('complementary', { name: 'Selected node' })).toBeVisible()
  await page.getByRole('button', { name: 'Expand' }).click()
  await expect(page.getByTestId('graph-counts')).toContainText('24 nodes')
})

test('Map route mode numbers the stops', async ({ page }) => {
  await page.goto('/map?route_from=a&route_to=b')
  await expect(page.getByTestId('graph-counts')).toContainText('route is highlighted')
  await page.getByText(/List view/).click()
  await expect(page.getByRole('region', { name: 'Nodes' }).getByRole('button', { name: /^1\. / })).toBeVisible()
})

test('What comes next shows the legend and the tree', async ({ page }) => {
  await page.goto('/next?skill=marketing%20principles')
  const legend = page.getByRole('region', { name: 'Legend' })
  await expect(legend).toContainText('Stated.')
  await expect(legend).toContainText('Policy.')
  await expect(page.locator('canvas').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Taxonomy status' })).toContainText('ESCO: Found')
  await page.waitForTimeout(500)
  if (shots) await page.screenshot({ path: `${shots}/next.png`, fullPage: true })
})

test('Path shows the gap, a route and the learning order, and resolves ambiguity', async ({ page }) => {
  await page.goto('/path?from=chef&to=software%20developer')
  const picker = page.getByRole('group', { name: /Which one do you mean/ })
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: /Chefs and Head Cooks/ }).click()

  await expect(page.getByRole('heading', { name: 'Skill gap' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Skill gap' }).getByRole('link', { name: 'develop automated migration methods' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Routes' }).getByRole('link', { name: 'create flowchart diagram' }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Show on map' })).toHaveAttribute('href', /\/map\?route_from=.*route_to=/)
  await expect(page.getByRole('region', { name: 'Learning order' })).toContainText('Step 1')
  await expect(page.getByRole('region', { name: 'Learning order' })).toContainText('engineering principles')
  await page.waitForTimeout(300)
  if (shots) await page.screenshot({ path: `${shots}/path.png`, fullPage: true })
})
