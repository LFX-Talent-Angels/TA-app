import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'three/examples/jsm/libs/fflate.module.js'

// The canvas UI against the real API: TA_LIVE=1 npx playwright test -c playwright.live.config.ts
// Needs TA_JOBS_ENABLED=1 (see README). Only the "plain chat" test may call the model.
test.skip(!process.env.TA_LIVE || !!process.env.TA_LIVE_PROFILES, 'live API without profiles only')

const API = process.env.VITE_TA_API_URL ?? 'http://127.0.0.1:8000'
const SAMPLE = process.env.TA_SAMPLE_XLSX ?? resolve(process.cwd(), '../docs/plans/samples/sample-curriculum.xlsx')
const shots = process.env.SHOTS_DIR
if (shots) mkdirSync(shots, { recursive: true })

const ask = (page: Page) => page.getByRole('combobox', { name: /Ask a question/ })
const log = (page: Page) => page.getByRole('log', { name: 'Conversation' })
const canvas = (page: Page) => page.getByTestId('canvas')
const tabs = (page: Page) => canvas(page).getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')

/** Chat turns that called the model, counted from the replies. */
let modelTurns = 0

/** Collects console errors, failed requests and 4xx/5xx responses so a test can assert there are none. */
function watch(page: Page) {
  const bad: string[] = []
  // A server without profiles answers 404 to /v1/profiles; Chrome logs it without the URL.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404 (Not Found)')) bad.push(`console: ${m.text()}`) })
  page.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`))
  page.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && bad.push(`failed: ${r.method()} ${r.url()} ${r.failure()?.errorText}`))
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/v1/profiles')) bad.push(`${r.status()}: ${r.request().method()} ${r.url()}`) })
  page.on('response', async (r) => {
    if (!r.url().endsWith('/v1/chat') || r.request().method() !== 'POST' || !r.ok()) return
    const body = (await r.json().catch(() => null)) as { usage?: { gen_ai?: { calls?: number } } } | null
    if ((body?.usage?.gen_ai?.calls ?? 0) > 0) modelTurns++
  })
  return bad
}

async function settled(page: Page) {
  await expect(log(page).getByRole('status').filter({ hasText: /^Working/ })).toHaveCount(0, { timeout: 150_000 })
  await expect(log(page).getByRole('alert')).toHaveCount(0)
}

async function send(page: Page, text: string) {
  await ask(page).fill(text)
  // The command popup takes Enter while a name is still being typed, so use the button.
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await settled(page)
}

async function shot(page: Page, name: string, wait = 800) {
  if (!shots) return
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `${shots}/${name}.png` })
}

test.use({ viewport: { width: 1440, height: 900 } })
test.describe.configure({ mode: 'serial' })

test.afterAll(() => {
  console.log(`model-backed chat turns: ${modelTurns}`)
  expect(modelTurns).toBeLessThanOrEqual(15)
})

test('the API is healthy: five taxonomies, tagging on, no sample data', async ({ page, request }) => {
  const health = (await (await request.get(`${API}/v1/health`)).json()) as { suites: { reachable: boolean }[]; jobs_enabled: boolean }
  expect(health.suites.filter((s) => s.reachable)).toHaveLength(5)
  expect(health.jobs_enabled).toBe(true)
  const bad = watch(page)
  await page.goto('/')
  await expect(page.getByTestId('health-chip')).toContainText('5 taxonomies')
  await expect(page.getByRole('button', { name: 'Attach a file' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Sample data')
  expect(bad).toEqual([])
})

test('plain chat: chef with a pick, then pay and outlook', async ({ page }) => {
  test.setTimeout(420_000)
  const bad = watch(page)
  await page.goto('/')

  await send(page, 'chef')
  const picker = log(page).getByRole('group', { name: /Which one do you mean\? BLS/ })
  await expect(picker).toBeVisible()
  await shot(page, 'chef')
  await picker.getByRole('button', { name: /^Chefs and Head Cooks/ }).click()
  await settled(page)
  await expect(log(page).getByText('Chefs and Head Cooks (BLS)')).toBeVisible()
  await expect(page).toHaveURL(/\/c\/[^/]+$/)

  await send(page, 'what is the pay and outlook for software developers in BLS?')
  await expect(log(page)).toContainText(/\$\d{3},\d{3}/)
  await shot(page, 'pay')
  expect(bad).toEqual([])
})

test('commands open canvas tabs: map, path, flows, market list, node card; export and reload', async ({ page }) => {
  test.setTimeout(420_000)
  const bad = watch(page)
  await page.goto('/')

  await send(page, '/map use object-oriented programming')
  await expect(tabs(page).filter({ hasText: /^Map: use object-oriented programming$/ })).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByTestId('graph-counts')).toContainText(/\d+ nodes, \d+ links/)
  await expect(canvas(page).locator('canvas').first()).toBeVisible()
  await canvas(page).getByRole('button', { name: 'Nodes', exact: true }).click()
  await canvas(page).getByRole('listbox', { name: 'Nodes' }).getByRole('option').nth(1).click()
  const details = canvas(page).getByRole('complementary', { name: 'Selected node' })
  await expect(details.getByRole('heading').first()).toBeVisible()
  await expect(details).toContainText('in ESCO')
  await shot(page, 'map', 2500)

  await canvas(page).getByRole('button', { name: 'Export' }).click()
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /^CSV/ }).click()])
  expect(csv.suggestedFilename()).toBe('map-use-object-oriented-programming.csv')
  expect((await readFile(await csv.path(), 'utf8')).trim().split('\r\n').length).toBeGreaterThan(1)

  // A plain path question (the Path chip's wording) opens the tab with the gap and routes.
  await send(page, 'path from web developer to software developer')
  await expect(tabs(page).filter({ hasText: /^Path: web developer to software developer$/ })).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByRole('tab', { name: 'Gap' })).toBeVisible()
  await expect(log(page)).not.toContainText('ranked:')

  // The roadmap phrasing fills the same tab's learning order.
  await send(page, 'what is the learning order from web developer to software developer?')
  await expect(tabs(page).filter({ hasText: /^Path: web developer to software developer$/ })).toHaveAttribute('aria-selected', 'true')
  const order = canvas(page).getByRole('group', { name: 'Learning order from web developer to software developer' })
  await expect(order.getByRole('group', { name: /^Step 1/ }).getByRole('button').first()).toBeVisible()
  await shot(page, 'path')

  await send(page, '/successors marketing principles')
  await expect(tabs(page).filter({ hasText: /^What comes next: marketing principles$/ })).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByTestId('flow-column').first()).toBeVisible()
  await shot(page, 'next')

  await send(page, 'what comes before use object-oriented programming')
  await expect(tabs(page).filter({ hasText: /^What comes before: use object-oriented programming$/ })).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByTestId('flow-column').first()).toBeVisible()
  await shot(page, 'before')

  // "depth 3" and "breadth 6" are options of the walk, never items of the list.
  await send(page, 'connect these: SQL, Python, statistics, depth 3, breadth 6')
  await expect(tabs(page).filter({ hasText: /^Market list: 3 items$/ })).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 })
  const items = canvas(page).getByRole('table', { name: 'How each item on your list was matched' }).getByRole('rowheader')
  expect((await items.allTextContents()).sort()).toEqual(['Python', 'SQL', 'statistics'])
  await canvas(page).getByRole('button', { name: 'Scope' }).click()
  const form = page.getByRole('form', { name: 'Re-run market list' })
  await expect(form.getByLabel('Depth')).toHaveValue('3')
  await expect(form.getByLabel('Breadth')).toHaveValue('6')
  await shot(page, 'market', 2500)
  await page.keyboard.press('Escape')

  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search taxonomies' }).fill('software developer')
  await page.keyboard.press('Enter')
  const search = page.getByRole('dialog', { name: 'Search taxonomies' })
  await search.locator('[cmdk-group]').filter({ hasText: /^BLS/ }).getByRole('option', { name: /Software Developers/ }).click({ timeout: 90_000 })
  await expect(canvas(page).getByRole('heading', { name: 'Software Developers' })).toBeVisible({ timeout: 60_000 })
  await expect(canvas(page).getByText('Median annual wage')).toBeVisible()
  await shot(page, 'node')

  const open = await tabs(page).allTextContents()
  expect(open).toHaveLength(6)
  await page.reload()
  await expect(tabs(page)).toHaveCount(6, { timeout: 60_000 })
  expect((await tabs(page).allTextContents()).sort()).toEqual(open.sort())
  await expect(log(page)).toContainText('connect these: SQL, Python, statistics')
  expect(bad).toEqual([])
})

test('tag the sample curriculum: decide, save, and open the tagged copy', async ({ page }) => {
  test.setTimeout(300_000)
  const bad = watch(page)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Attach a file' })).toBeVisible()
  await page.getByTestId('attach-input').setInputFiles(SAMPLE)
  await page.getByTestId('attachment').getByRole('button', { name: 'Tag against taxonomies' }).click()
  await expect(tabs(page).filter({ hasText: /^Tagging: sample-curriculum\.xlsx$/ })).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 })
  await expect(canvas(page).getByTestId('tag-meta')).toContainText('8 rows tagged against', { timeout: 150_000 })
  await shot(page, 'tag-table')

  const cells = canvas(page).locator('[data-cell]')
  const editor = page.getByRole('dialog')
  const bar = canvas(page).getByTestId('unsaved-bar')

  await cells.nth(0).click()
  await editor.getByRole('button', { name: /^Accept / }).click()
  await expect(bar).toContainText('1 unsaved decision')
  await expect(cells.nth(0)).toBeFocused()

  const withAlt = canvas(page).getByRole('button', { name: /alternatives?\. Change$/ }).and(canvas(page).locator('[data-r]:not([data-r="0"])')).first()
  const alternatives = await withAlt.count()
  if (alternatives) {
    await withAlt.click()
    await editor.getByRole('button', { name: /alternative 2$/ }).click()
    await expect(bar).toContainText('2 unsaved decisions')
  }

  // A gap on the last row, by keyboard.
  await cells.last().focus()
  await page.keyboard.press('g')
  const staged = alternatives ? 3 : 2
  await expect(bar).toContainText(`${staged} unsaved decisions`)

  // "Use my tag" searches this taxonomy on the real graph: the third row, not yet touched.
  await canvas(page).locator('[data-cell][data-r="2"]').first().click()
  await editor.getByRole('textbox', { name: /^Use my tag/ }).fill('SQL')
  await editor.getByRole('textbox', { name: /^Use my tag/ }).press('Enter')
  await editor.locator('form').getByRole('button').nth(1).click({ timeout: 60_000 })
  await expect(bar).toContainText(`${staged + 1} unsaved decisions`)
  await shot(page, 'tag-staged')

  await bar.getByRole('button', { name: 'Save decisions' }).click()
  await expect(canvas(page).getByRole('status', { name: 'Last save' })).toContainText(`Saved ${staged + 1} decisions.`, { timeout: 60_000 })
  await expect(bar).toHaveCount(0)

  const menu = page.getByRole('menu')
  await canvas(page).getByRole('button', { name: 'Export' }).click()
  for (const name of [/^Your file, unchanged/, /^Your file \+ tag columns/, /^Review workbook/, /^Gaps \(CSV\)/]) {
    await expect(menu.getByRole('menuitem', { name })).toBeEnabled({ timeout: 90_000 })
    await expect(menu.getByRole('menuitem', { name })).not.toContainText('Updating…')
  }
  await expect(menu.getByRole('menuitem', { name: /^Your file \+ tag columns/ })).not.toContainText('Older than your saved decisions')
  await shot(page, 'tag-downloads')

  const [download] = await Promise.all([page.waitForEvent('download'), menu.getByRole('menuitem', { name: /^Your file \+ tag columns/ }).click()])
  expect(download.suggestedFilename()).toBe('sample-curriculum-tagged.xlsx')
  const bytes = await readFile(await download.path())
  if (shots) await download.saveAs(`${shots}/sample-curriculum-tagged.xlsx`)
  const parts = unzipSync(new Uint8Array(bytes))
  expect(Object.keys(parts)).toContain('xl/workbook.xml')
  const xml = Object.entries(parts).filter(([name]) => name.endsWith('.xml')).map(([, data]) => strFromU8(data)).join('')
  expect(xml).toContain('ESCO Tag')
  expect(xml).toContain('Write SQL queries to filter, join and aggregate tables')
  expect(xml).toContain('Changed by you')
  expect(xml).toContain('Gap (you)')

  // The tab keeps only the project id: the rows come back from the server, edits included.
  await page.reload()
  await expect(canvas(page).getByTestId('tag-meta')).toContainText('8 rows tagged against', { timeout: 60_000 })
  await expect(canvas(page).getByRole('group', { name: 'Show rows' }).getByRole('button', { name: /^Changed by you/ })).not.toContainText(/^Changed by you0$/)
  await shot(page, 'tag-after-reload')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await shot(page, 'tag-after-reload-dark')
  expect(bad).toEqual([])
})

test('a market needs sample: attach, check the assumptions, take it to Excel', async ({ page }) => {
  test.setTimeout(300_000)
  const bad = watch(page)
  await page.goto('/')
  await page.getByRole('button', { name: /attach a sample list of needs/ }).click()
  const chip = page.getByTestId('attachment')
  await expect(chip).toContainText('list · 12 items · with your assumptions')
  await chip.getByRole('button', { name: 'Check our assumptions' }).click()
  const region = canvas(page).getByRole('region', { name: 'Your assumptions checked' })
  await expect(region).toContainText('Confirmed', { timeout: 150_000 })
  await expect(region).toContainText('Not in the graph')
  await expect(canvas(page).getByRole('region', { name: 'Unexpected connections' }).getByRole('listitem').first()).toBeVisible()
  await shot(page, 'discover-assumptions')
  await canvas(page).getByRole('button', { name: 'Export' }).click()
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 150_000 }), page.getByRole('menuitem', { name: /^Excel/ }).click()])
  const data = await readFile(await download.path())
  expect(Object.keys(unzipSync(new Uint8Array(data)))).toContain('xl/workbook.xml')
  expect(bad).toEqual([])
})

test('a hello gets an instant answer labelled as Talent Angels', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/')
  await send(page, 'hi')
  await expect(log(page)).toContainText('From Talent Angels')
  expect(bad).toEqual([])
})
