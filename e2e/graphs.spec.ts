import { expect, test, type Page } from '@playwright/test'

const shots = process.env.SHOTS_DIR

const ask = (page: Page) => page.getByRole('combobox', { name: /Ask a question/ })
const canvas = (page: Page) => page.getByTestId('canvas')
const tab = (page: Page, name: RegExp) => canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab', { name })
const card = (page: Page, kind: string) => page.getByRole('log').locator(`[data-testid="artifact-card"][data-kind="${kind}"]`)

async function send(page: Page, text: string) {
  await ask(page).fill(text)
  // The command popup takes Enter while a name is still being typed, so use the button.
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
}

async function shot(page: Page, name: string) {
  if (!shots) return
  await page.waitForTimeout(600) // let the graph finish fitting
  await page.screenshot({ path: `${shots}/redesign-p2-${name}.png` })
}

test.use({ viewport: { width: 1440, height: 900 } })

test('/map opens a canvas tab, Expand adds nodes, and chat keeps a summary card', async ({ page }) => {
  await page.goto('/')
  await send(page, '/map use object-oriented programming')

  await expect(tab(page, /^Map: use object-oriented programming$/)).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByTestId('graph-counts')).toContainText('21 nodes')
  await expect(canvas(page).locator('canvas').first()).toBeVisible()
  expect((await canvas(page).getByRole('img', { name: /^Graph of/ }).boundingBox())!.width).toBeGreaterThan(300)
  await expect(card(page, 'map')).toContainText('21 nodes, 50 links')
  await expect(page.getByRole('log').locator('canvas')).toHaveCount(0)
  await shot(page, 'map')

  await canvas(page).getByText(/List view/).click()
  await canvas(page).getByRole('region', { name: 'Nodes' }).getByRole('button').first().click()
  await canvas(page).getByRole('button', { name: 'Expand' }).click()
  await expect(canvas(page).getByTestId('graph-counts')).toContainText('24 nodes')
  await expect(card(page, 'map')).toContainText('24 nodes')

  // Re-run with another depth goes through chat and lands on the same tab.
  await canvas(page).getByRole('button', { name: 'Scope' }).click()
  await page.getByRole('form', { name: 'Re-run map' }).getByRole('button', { name: 'Re-run' }).click()
  await expect(page.getByRole('log')).toContainText('--depth 2 --breadth 4')
  await expect(canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')).toHaveCount(1)
})

test('a path question opens a Path tab, and Show on map opens a map tab', async ({ page }) => {
  await page.goto('/')
  await send(page, 'path from web developer to software developer')

  await expect(tab(page, /^Path: web developer to software developer$/)).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByRole('heading', { name: 'Skill gap' })).toBeVisible()
  const views = canvas(page).getByRole('tablist', { name: 'Path views' })
  await views.getByRole('tab', { name: 'Learning order' }).click()
  await expect(canvas(page).getByRole('region', { name: 'Learning order' })).toContainText('Step 1')
  await shot(page, 'path')
  await views.getByRole('tab', { name: 'Routes' }).click()

  await canvas(page).getByRole('button', { name: 'Show on map' }).click()
  await expect(page.getByRole('log')).toContainText('/map --route')
  await expect(tab(page, /^Map: /)).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByTestId('graph-counts')).toContainText('route is highlighted')

  // Arrow keys move between tabs.
  await tab(page, /^Map: /).press('ArrowLeft')
  await expect(tab(page, /^Path: /)).toHaveAttribute('aria-selected', 'true')
})

test('/successors shows the legend', async ({ page }) => {
  await page.goto('/')
  await send(page, '/successors marketing principles')
  await expect(tab(page, /^What comes next: marketing principles$/)).toBeVisible()
  const legend = canvas(page).getByRole('region', { name: 'Legend' })
  await expect(legend).toContainText('Stated.')
  await expect(legend).toContainText('Policy.')
})

test('a market list opens a discover tab; a pick and re-run show the delta', async ({ page }) => {
  await page.goto('/')
  await send(page, 'connect these: SQL, Python, statistics')
  await expect(tab(page, /^Market list: 7 items$/)).toHaveAttribute('aria-selected', 'true')

  const unclear = canvas(page).getByRole('region', { name: 'Unclear items' })
  await unclear.locator('summary').first().click()
  await unclear.getByRole('group').first().getByRole('button').first().click()
  await unclear.getByRole('button', { name: /Re-run with 1 pick/ }).click()
  await expect(canvas(page).getByTestId('delta')).toContainText('links 3 → 4')
  await expect(card(page, 'discover')).toContainText('4 links')
  await shot(page, 'market')
})

test('Ctrl+K opens a node card as a canvas tab', async ({ page }) => {
  await page.goto('/')
  await expect(ask(page)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search taxonomies' }).fill('chef')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog', { name: 'Search taxonomies' }).getByRole('option', { name: /Chefs and Head Cooks/ }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(tab(page, /Chefs and Head Cooks/)).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByRole('heading', { name: 'Chefs and Head Cooks' })).toBeVisible()
  await expect(canvas(page).getByText('Median annual wage')).toBeVisible()
  await shot(page, 'node')
})

test('a canvas action taken on a page without a composer lands in chat', async ({ page }) => {
  await page.goto('/settings')
  await expect(page.getByLabel('Provider')).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search taxonomies' }).fill('chef')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog', { name: 'Search taxonomies' }).getByRole('option', { name: /Chefs and Head Cooks/ }).click()
  await canvas(page).getByRole('button', { name: 'Ask about this' }).click()
  await expect(ask(page)).toHaveValue('tell me about Chefs and Head Cooks')
  await expect(page.getByTestId('context-pill')).toContainText('Chefs and Head Cooks')
})

test('a node chip in chat opens its card in the canvas', async ({ page }) => {
  await page.goto('/')
  await send(page, 'chef')
  const chip = page.getByTestId('suite-results').getByRole('button').filter({ hasText: '·' }).first()
  await chip.click()
  await expect(canvas(page)).toBeVisible()
  await expect(page).toHaveURL(/\/c\/mock-session$/)
})

test('chips insert a template with the cursor at the argument', async ({ page }) => {
  await page.goto('/')
  const chips = page.getByRole('list', { name: 'Command templates' })
  const caret = () => ask(page).evaluate((el) => (el as HTMLInputElement).selectionStart)

  await chips.getByRole('button', { name: 'Map' }).click()
  await expect(ask(page)).toHaveValue('/map  --depth 2')
  await expect.poll(caret).toBe('/map '.length)
  await page.keyboard.type('chef')
  await expect(ask(page)).toHaveValue('/map chef --depth 2')

  await chips.getByRole('button', { name: 'Path' }).press('Enter')
  await expect(ask(page)).toHaveValue('path from  to ')
  await expect.poll(caret).toBe('path from '.length)

  await chips.getByRole('button', { name: 'What comes before' }).click()
  await expect(ask(page)).toHaveValue('/predecessors ')

  await chips.getByRole('button', { name: 'Market list' }).click()
  await expect(ask(page)).toHaveValue('connect these: ')
  await expect(page.getByTestId('chip-hint')).toContainText('Paste your list')

  await chips.getByRole('button', { name: 'Tag' }).click()
  await expect(ask(page)).toHaveValue('connect these: ')
  await expect(page.getByTestId('chip-hint')).toContainText('later phase')
})

test('Ask about this fills the composer and sends the node id', async ({ page }) => {
  await page.goto('/')
  await send(page, '/map use object-oriented programming')
  await canvas(page).getByText(/List view/).click()
  await canvas(page).getByRole('region', { name: 'Nodes' }).getByRole('button').first().click()
  await canvas(page).getByRole('button', { name: 'Ask about this' }).click()

  await expect(ask(page)).toHaveValue(/^tell me about /)
  await expect(page.getByTestId('context-pill')).toContainText('Context:')
  await expect(ask(page)).toBeFocused()
  const sent = await ask(page).inputValue()
  const request = page.getByRole('log').getByText(sent, { exact: true })
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(request).toBeVisible()
  // The mock answers a node id with that node at full confidence; free text would not.
  await expect(page.getByRole('log')).toContainText('confidence 100%')
})

test('reload restores the cards and the last tab; ?a= opens a given one', async ({ page }) => {
  await page.goto('/c/demo-canvas')
  await expect(card(page, 'map')).toBeVisible()
  await expect(card(page, 'successors')).toBeVisible()
  await expect(tab(page, /^What comes next/)).toHaveAttribute('aria-selected', 'true')

  await card(page, 'map').click()
  await expect(tab(page, /^Map: /)).toHaveAttribute('aria-selected', 'true')
  await page.reload()
  await expect(card(page, 'successors')).toBeVisible()
  await expect(tab(page, /^Map: /)).toHaveAttribute('aria-selected', 'true')

  // A closed tab stays closed after a reload; its card brings it back.
  await tab(page, /^What comes next/).locator('[data-close]').click()
  await page.reload()
  await expect(tab(page, /^Map: /)).toBeVisible()
  await expect(tab(page, /^What comes next/)).toHaveCount(0)

  // Delete closes the focused tab from the keyboard.
  await tab(page, /^Map: /).press('Delete')
  await expect(canvas(page).getByRole('tab')).toHaveCount(0)
  await card(page, 'map').click()

  const id = await card(page, 'successors').getAttribute('data-artifact-id')
  await card(page, 'successors').click()
  await expect(tab(page, /^What comes next/)).toBeVisible()
  await card(page, 'map').click()
  await page.goto(`/c/demo-canvas?a=${encodeURIComponent(id!)}`)
  await expect(tab(page, /^What comes next/)).toHaveAttribute('aria-selected', 'true')
})

test('focus mode widens the canvas, Esc returns, and closing gives focus back', async ({ page }) => {
  await page.goto('/c/demo-canvas')
  await expect(canvas(page)).toBeVisible()
  const narrow = (await canvas(page).boundingBox())!.width

  await canvas(page).getByRole('button', { name: 'Focus mode' }).click()
  await expect(canvas(page)).toHaveAttribute('data-focus-mode', '')
  await expect(ask(page)).toBeHidden()
  await expect(canvas(page)).toBeFocused()
  expect((await canvas(page).boundingBox())!.width).toBeGreaterThan(narrow)
  await shot(page, 'focus')

  await page.keyboard.press('Escape')
  await expect(ask(page)).toBeVisible()
  await expect(canvas(page).getByRole('button', { name: 'Focus mode' })).toBeFocused()

  await canvas(page).getByRole('button', { name: 'Close canvas' }).click()
  await card(page, 'map').click()
  await canvas(page).getByRole('button', { name: 'Close canvas' }).click()
  await expect(card(page, 'map')).toBeFocused()
})

test('running the same thing again focuses its tab instead of adding one', async ({ page }) => {
  await page.goto('/')
  await send(page, '/map use object-oriented programming')
  await send(page, '/successors marketing principles')
  await expect(tab(page, /^What comes next/)).toHaveAttribute('aria-selected', 'true')
  await send(page, '/map use object-oriented programming')
  await expect(tab(page, /^Map: /)).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')).toHaveCount(2)
})

test('dark theme canvas', async ({ page }) => {
  test.skip(!shots, 'screenshot only')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  await page.goto('/c/demo-canvas')
  await card(page, 'map').click()
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(canvas(page).locator('canvas').first()).toBeVisible()
  await shot(page, 'dark')
})
