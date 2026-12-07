import { expect, test, type Page } from '@playwright/test'

const shots = process.env.SHOTS_DIR

const ask = (page: Page) => page.getByRole('combobox', { name: /Ask a question/ })
const canvas = (page: Page) => page.getByTestId('canvas')
const tab = (page: Page, name: RegExp) => canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab', { name })
const card = (page: Page, kind: string) => page.getByRole('log').locator(`[data-testid="artifact-card"][data-kind="${kind}"]`)

/** Picks a node through the keyboard list, the way into the 3D graph that does not need pixels. */
async function pickNode(page: Page, name: RegExp | number) {
  await canvas(page).getByRole('button', { name: 'Nodes', exact: true }).click()
  const options = canvas(page).getByRole('listbox', { name: 'Nodes' }).getByRole('option')
  await (typeof name === 'number' ? options.nth(name) : options.filter({ hasText: name }).first()).click()
}
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Selected node' })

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
  expect((await canvas(page).getByRole('group', { name: /^3D graph of 21 nodes/ }).boundingBox())!.width).toBeGreaterThan(300)
  await expect(card(page, 'map')).toContainText('21 nodes, 50 links')
  await expect(page.getByRole('log').locator('canvas')).toHaveCount(0)
  await shot(page, 'map')

  await pickNode(page, 0)
  await panel(page).getByRole('button', { name: 'Expand from here' }).click()
  await expect(canvas(page).getByTestId('graph-counts')).toContainText('24 nodes')
  await expect(card(page, 'map')).toContainText('24 nodes')

  // Re-run with another depth goes through chat and lands on the same tab.
  await canvas(page).getByRole('button', { name: 'Scope' }).click()
  const form = page.getByRole('form', { name: 'Re-run map' })
  await form.getByLabel('Depth').fill('3')
  await form.getByLabel('Breadth').fill('6')
  await form.getByRole('button', { name: 'Re-run' }).click()
  await expect(page.getByRole('log')).toContainText('--depth 3 --breadth 6')
  await expect(canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')).toHaveCount(1)
})

test('the node list focuses a node: details, link count, Whole map, keyboard', async ({ page }) => {
  await page.goto('/')
  await send(page, '/map use object-oriented programming')
  const graph = canvas(page).getByRole('group', { name: /^3D graph of/ })
  // It turns once the pointer has been off it for 6 s.
  await expect(graph.locator('canvas')).toBeVisible()
  await page.mouse.move(40, 40)
  await expect(graph.locator('[data-rotating]')).toHaveAttribute('data-rotating', 'true', { timeout: 15_000 })
  await graph.hover({ position: { x: 300, y: 300 } })
  await expect(graph.locator('[data-rotating]')).toHaveAttribute('data-rotating', 'false')
  // The conversation is headed like its tab, not with the raw command.
  await expect(page.locator('p', { hasText: /^Map: use object-oriented programming$/ })).toBeVisible()
  await shot(page, 'map-3d')

  await pickNode(page, /^C#/)
  await expect(panel(page).getByRole('heading', { name: 'C#' })).toBeVisible()
  await expect(panel(page)).toContainText('Skill in ESCO')
  await expect(panel(page)).toContainText('12 of 50 links')
  await expect(panel(page).getByRole('heading', { name: /^Needed by, essential/ })).toBeVisible()
  await expect(canvas(page).getByTestId('focus-bar')).toContainText('C#: 12 of 50 links')
  await expect(canvas(page).locator('[aria-live]').filter({ hasText: 'C#, skill, 12 links' })).toHaveCount(1)
  await expect(graph.locator('[data-rotating]')).toHaveAttribute('data-rotating', 'false')

  await canvas(page).getByRole('button', { name: 'Whole map' }).click()
  await expect(canvas(page).getByRole('button', { name: 'Whole map' })).toHaveAttribute('aria-pressed', 'true')
  await expect(panel(page)).toBeVisible()

  // Esc returns to the whole map; arrows and Enter pick again; [ and ] step through on the graph.
  const list = canvas(page).getByRole('listbox', { name: 'Nodes' })
  await list.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await list.press('Home')
  await list.press('Enter')
  await expect(panel(page).getByRole('heading', { name: 'use object-oriented programming' })).toBeVisible()
  await graph.press(']')
  await expect(panel(page).getByRole('heading', { name: 'C#' })).toBeVisible()
  await graph.press('[')
  await expect(panel(page).getByRole('heading', { name: 'use object-oriented programming' })).toBeVisible()
  await graph.press('Escape')
  await expect(panel(page)).toHaveCount(0)

  // The legend hides a kind from the graph and the list.
  await canvas(page).getByRole('button', { name: 'Close the list' }).click()
  const occupations = canvas(page).getByRole('button', { name: /Occupations/ })
  await occupations.click()
  await expect(occupations).toHaveAttribute('aria-pressed', 'false')
  await canvas(page).getByRole('button', { name: 'Nodes', exact: true }).click()
  await expect(list.getByRole('option')).toHaveCount(21 - 14)
})

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the graph does not turn', async ({ page }) => {
    await page.goto('/')
    await send(page, '/map use object-oriented programming')
    const graph = canvas(page).locator('[data-rotating]')
    await expect(graph.locator('canvas')).toBeVisible()
    await page.waitForTimeout(1500) // longer than the assembly would take
    await expect(graph).toHaveAttribute('data-rotating', 'false')
    await expect(canvas(page).getByRole('button', { name: /turning/ })).toHaveCount(0)
  })
})

test('without WebGL the map shows its node list', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof real
  })
  await page.goto('/')
  await send(page, '/map use object-oriented programming')
  await expect(canvas(page)).toContainText('3D view needs WebGL; showing the list')
  await canvas(page).getByRole('option', { name: /C#/ }).click()
  await expect(panel(page)).toContainText('12 of 50 links')
})

test('a roadmap with an unclear start shows a picker, and a pick asks for the path again', async ({ page }) => {
  await page.goto('/')
  await send(page, '/roadmap chef | cook')

  const picker = canvas(page).getByRole('group', { name: /Which one do you mean\?/ })
  await expect(picker).toBeVisible()
  await expect(canvas(page)).toContainText('found several matches for the starting job')
  await picker.getByRole('button').first().click()
  await expect(page.getByRole('log')).toContainText(/path from .+ to cook in ESCO/)
})

test('a path question opens a Path tab, and Show on map opens a map tab', async ({ page }) => {
  await page.goto('/')
  await send(page, 'path from web developer to software developer')

  await expect(tab(page, /^Path: web developer to software developer$/)).toHaveAttribute('aria-selected', 'true')
  // The learning order first, as a flow: from, three step columns, to.
  const order = canvas(page).getByRole('region', { name: 'Learning order' })
  await expect(order.getByTestId('flow-column')).toHaveCount(5)
  for (const step of ['Step 1', 'Step 2', 'Step 3']) await expect(order.getByRole('group', { name: step, exact: true })).toBeVisible()
  await expect(order.locator('[data-wire="policy"]').first()).toHaveAttribute('stroke-dasharray', '4 4')
  await expect(order.getByRole('region', { name: 'Key' })).toContainText('Talent Angels rule')
  await order.getByText('Steps as a list').click()
  await expect(order.getByRole('listitem').filter({ hasText: 'engineering principles' }).first()).toBeVisible()
  const views = canvas(page).getByRole('tablist', { name: 'Path views' })
  await views.getByRole('tab', { name: 'Gap' }).click()
  await expect(canvas(page).getByRole('heading', { name: 'Skill gap' })).toBeVisible()
  await views.getByRole('tab', { name: 'Routes' }).click()
  const routes = canvas(page).getByRole('region', { name: 'Routes', exact: true })
  await expect(routes.getByRole('button', { name: 'create flowchart diagram' })).toBeVisible()
  await expect(routes.getByRole('list', { name: 'Routes as a list' })).toContainText('Route score')

  await canvas(page).getByRole('button', { name: 'Show on map' }).click()
  await expect(page.getByRole('log')).toContainText('/map --route')
  await expect(tab(page, /^Map: /)).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByTestId('graph-counts')).toContainText('route is highlighted')

  // Arrow keys move between tabs.
  await tab(page, /^Map: /).press('ArrowLeft')
  await expect(tab(page, /^Path: /)).toHaveAttribute('aria-selected', 'true')
})

test('What comes next is a flow: key, +N more, details by keyboard, Scope re-run in place', async ({ page }) => {
  await page.goto('/')
  await send(page, '/successors marketing principles')
  await expect(tab(page, /^What comes next: marketing principles$/)).toBeVisible()
  await expect(canvas(page).getByTestId('flow-column')).toHaveCount(3)
  await expect(canvas(page).getByRole('region', { name: 'Key' })).toContainText('Talent Angels rule')
  await expect(canvas(page).locator('[data-wire="stated"]').first()).toBeVisible()

  // Hiding our rule leaves only what the taxonomy states; showing it again brings the rest back.
  await expect(canvas(page).getByRole('region', { name: 'Key' })).toContainText('Stated by ESCO')
  const rule = canvas(page).getByRole('checkbox', { name: 'Show Talent Angels rule' })
  await rule.uncheck()
  await expect(canvas(page).locator('[data-wire="policy"]')).toHaveCount(0)
  await rule.check()
  await expect(canvas(page).locator('[data-wire="policy"]').first()).toBeAttached()

  // Six skills two steps out: four rows and "+2 more", which opens in place.
  const far = canvas(page).getByRole('group', { name: '2 steps after' })
  await expect(far.locator('[data-node]')).toHaveCount(4)
  await far.getByRole('button', { name: 'Show 2 more in 2 steps after' }).press('Enter')
  await expect(far.locator('[data-node]')).toHaveCount(6)

  const node = canvas(page).getByRole('button', { name: 'implement marketing strategies', exact: true }).first()
  await node.press('Enter')
  await expect(panel(page).getByRole('heading', { name: 'implement marketing strategies' })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'What comes next' })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'What comes before' })).toBeVisible()
  await panel(page).getByRole('button', { name: 'Close details' }).press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(node).toBeFocused()

  await canvas(page).getByRole('button', { name: 'Scope' }).first().click()
  const form = page.getByRole('form', { name: 'Re-run what comes next' })
  await form.getByLabel('Depth').fill('3')
  await form.getByRole('button', { name: 'Re-run' }).click()
  await expect(page.getByRole('log')).toContainText('/successors marketing principles --depth 3 --breadth 4')
  await expect(canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')).toHaveCount(1)
})

test('the What comes before chip opens a flow that ends, on the right, at the skill', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('list', { name: 'Command templates' }).getByRole('button', { name: 'What comes before' }).click()
  await page.keyboard.type('align software with system architectures')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(tab(page, /^What comes before: align software with system architectures$/)).toHaveAttribute('aria-selected', 'true')
  await expect(card(page, 'predecessors')).toContainText('7 skills')

  const columns = canvas(page).getByTestId('flow-column')
  await expect(columns).toHaveCount(3)
  await expect(columns.last()).toHaveAttribute('aria-label', 'This skill')
  const x = canvas(page).getByRole('button', { name: 'align software with system architectures', exact: true }).first()
  const earlier = canvas(page).getByRole('button', { name: 'ICT system integration', exact: true }).first()
  expect((await x.boundingBox())!.x).toBeGreaterThan((await earlier.boundingBox())!.x)
  await expect(canvas(page)).toContainText('O*NET, BLS and JobTech have no order data')
  // What was searched is what the chat says it read from.
  await expect(page.getByRole('log')).toContainText('From ESCO')
  await expect(page.getByRole('log')).not.toContainText('From ESCO, O*NET')

  await canvas(page).getByRole('button', { name: 'Scope' }).first().click()
  const form = page.getByRole('form', { name: 'Re-run what comes before' })
  await form.getByLabel('Breadth').fill('6')
  await form.getByRole('button', { name: 'Re-run' }).click()
  await expect(page.getByRole('log')).toContainText('--depth 2 --breadth 6')
  await expect(canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')).toHaveCount(1)
})

test('plain phrases open What comes before too', async ({ page }) => {
  await page.goto('/')
  await send(page, 'what comes before align software with system architectures?')
  await expect(tab(page, /^What comes before/)).toBeVisible()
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

  // A new depth keeps the pick: without it the sample data would go back to 3 links.
  await canvas(page).getByRole('button', { name: 'Scope' }).click()
  const form = page.getByRole('form', { name: 'Re-run market list' })
  await form.getByLabel('Depth').fill('3')
  await form.getByRole('button', { name: 'Re-run' }).click()
  await expect(canvas(page).getByTestId('delta')).toContainText('totals did not change')
  await expect(canvas(page).getByTestId('applied-picks')).toBeVisible()
  await expect(canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')).toHaveCount(1)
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

  // Path opens a form with a start, an end and a taxonomy, and sends the question.
  await chips.getByRole('button', { name: 'Path' }).press('Enter')
  const form = page.getByRole('dialog', { name: 'Find a path' })
  await expect(form.getByRole('button', { name: 'Find path' })).toBeDisabled()
  await form.getByLabel('Start').fill('web developer')
  await form.getByLabel('End').fill('software developer')
  await form.getByLabel('Taxonomy').selectOption('esco')
  await form.getByRole('button', { name: 'Find path' }).click()
  await expect(page.getByRole('log')).toContainText('path from web developer to software developer in ESCO')

  await chips.getByRole('button', { name: 'What comes before' }).click()
  await expect(ask(page)).toHaveValue('/predecessors ')

  await chips.getByRole('button', { name: 'Market list' }).click()
  await expect(ask(page)).toHaveValue('connect these: ')
  await expect(page.getByTestId('chip-hint')).toContainText('Paste your list')

  // Tagging starts from a file, not from the composer.
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), chips.getByRole('button', { name: 'Tag a file' }).click()])
  expect(chooser.isMultiple()).toBe(false)
  await expect(ask(page)).toHaveValue('connect these: ')
})

test('Ask about this fills the composer and sends the node id', async ({ page }) => {
  await page.goto('/')
  await send(page, '/map use object-oriented programming')
  await pickNode(page, 0)
  await panel(page).getByRole('button', { name: 'Ask about this' }).click()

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
