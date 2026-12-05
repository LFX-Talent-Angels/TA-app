import { readFile, writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const shots = process.env.SHOTS_DIR

const ask = (page: Page) => page.getByRole('combobox', { name: /Ask a question/ })
const canvas = (page: Page) => page.getByTestId('canvas')

async function send(page: Page, text: string) {
  await ask(page).fill(text)
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
}

/** Opens Export and picks a format; returns what was downloaded. */
async function exportAs(page: Page, item: string | RegExp, keepAs?: string) {
  await canvas(page).getByRole('button', { name: 'Export' }).click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()])
  const data = await readFile(await download.path())
  if (shots) await writeFile(`${shots}/${keepAs ?? download.suggestedFilename()}`, data)
  return { name: download.suggestedFilename(), data, text: data.toString('utf8') }
}

const isPng = (data: Buffer) => data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'

async function shotMenu(page: Page, name: string) {
  if (!shots) return
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark')
    await canvas(page).getByRole('button', { name: 'Export' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${shots}/menu-${name}-${theme}.png` })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
}

test.use({ viewport: { width: 1440, height: 900 } })

test('a map exports CSV, JSON and a PNG of the 3D view', async ({ page }) => {
  await page.goto('/')
  await send(page, '/map use object-oriented programming')
  await expect(canvas(page).locator('canvas').first()).toBeVisible()
  await page.waitForTimeout(1500) // the assembly
  await shotMenu(page, 'map')

  const csv = await exportAs(page, /^CSV/)
  expect(csv.name).toBe('map-use-object-oriented-programming.csv')
  expect(csv.text.split('\r\n')[0]).toBe('﻿from,from_id,relation,strength,to,to_id,source')
  expect(csv.text.trim().split('\r\n')).toHaveLength(51)

  const json = await exportAs(page, 'JSON')
  expect(JSON.parse(json.text).nodes).toHaveLength(21)

  const png = await exportAs(page, /^PNG/)
  expect(png.name).toBe('map-use-object-oriented-programming.png')
  expect(isPng(png.data)).toBe(true)
  expect(png.data.length).toBeGreaterThan(20_000) // a blank frame compresses to far less
  // Twice the stage, plus the caption strip.
  const stage = (await canvas(page).getByRole('group', { name: /^3D graph of/ }).boundingBox())!
  expect(png.data.readUInt32BE(16)).toBe(Math.round(stage.width) * 2)
  expect(png.data.readUInt32BE(20)).toBe(Math.round(stage.height) * 2 + 120)
  if (shots) {
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.waitForTimeout(600)
    await exportAs(page, /^PNG/, 'map-dark.png')
  }
})

test('a path exports Markdown, CSV, SVG and PNG; the Gap view has no drawing', async ({ page }) => {
  await page.goto('/')
  await send(page, 'path from web developer to software developer')
  await expect(canvas(page).getByTestId('flow-column').first()).toBeVisible()
  await shotMenu(page, 'path')

  const markdown = await exportAs(page, 'Markdown checklist')
  expect(markdown.name).toBe('path-web-developer-to-software-developer.md')
  expect(markdown.text).toContain('- [ ] engineering principles')
  expect(markdown.text).toContain('### Skill gap')
  expect(markdown.text).toContain('### Routes')

  const csv = await exportAs(page, 'CSV')
  expect(csv.text.split('\r\n')[0]).toBe('﻿section,taxonomy,step,skill,id,stated_or_policy,note')

  const svg = await exportAs(page, 'SVG')
  expect(svg.name).toBe('path-web-developer-to-software-developer.svg')
  expect(svg.text).toContain('Sample data')
  expect(svg.text).toContain('Talent Angels rule')
  const png = await exportAs(page, 'PNG')
  expect(isPng(png.data)).toBe(true)

  await canvas(page).getByRole('tablist', { name: 'Path views' }).getByRole('tab', { name: 'Gap' }).click()
  await canvas(page).getByRole('button', { name: 'Export' }).click()
  await expect(page.getByRole('menuitem', { name: /^SVG/ })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: /^SVG/ })).toContainText('No drawing in this view')
})

test('What comes before exports an SVG that stands alone', async ({ page }) => {
  await page.goto('/')
  await send(page, '/predecessors align software with system architectures')
  await expect(canvas(page).getByTestId('flow-column')).toHaveCount(3)
  // The footnote is in the app's words, not the API's field names.
  await expect(canvas(page)).toContainText('Ordered by Talent Angels rule learn-order-v1')
  await expect(canvas(page)).not.toContainText('stated_prerequisite')

  const svg = await exportAs(page, 'SVG')
  expect(svg.name).toBe('what-comes-before-align-software-with-system-architectures.svg')
  expect(svg.text).not.toContain('class=')
  expect(svg.text).not.toContain('oklch')
  // It parses as SVG, with the start's name in it.
  const parsed = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    return { root: doc.documentElement.nodeName, errors: doc.getElementsByTagName('parsererror').length, text: doc.documentElement.textContent }
  }, svg.text)
  expect(parsed.root).toBe('svg')
  expect(parsed.errors).toBe(0)
  expect(parsed.text).toContain('align software')
  expect((await exportAs(page, 'PNG')).data.length).toBeGreaterThan(10_000)
  expect((await exportAs(page, 'Markdown')).text).toContain('### 1 step before')

  if (shots) {
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await exportAs(page, 'PNG', 'walk-dark.png')
  }
})

test('a market list, a node card and a chat answer can be taken away', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
  await page.goto('/')
  await send(page, 'connect these: SQL, Python, statistics')
  await expect(canvas(page).getByTestId('graph-counts')).toBeVisible()
  expect((await exportAs(page, /^Excel/)).name).toBe('market-list-7-items.xlsx')
  const csv = await exportAs(page, /^CSV/)
  expect(csv.name).toBe('market-list-7-items.csv')
  expect(csv.text).toContain('\r\nconnector,')

  await send(page, 'chef')
  await expect(page.getByTestId('suite-results')).toBeVisible()
  await page.getByRole('log').getByRole('button', { name: 'Copy as Markdown' }).last().click()
  await expect(page.getByRole('log')).toContainText('Copied')
  expect(await clipboard()).toMatch(/^_From [\s\S]*\]\(http:\/\/data\.europa\.eu/)

  await page.getByTestId('suite-results').getByRole('button').filter({ hasText: '·' }).first().click()
  await expect(canvas(page).getByRole('region', { name: 'Direct links' })).toBeVisible()
  const json = await exportAs(page, 'JSON')
  expect(JSON.parse(json.text).node.id).toMatch(/:/)
  await canvas(page).getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: 'Copy link' }).click()
  await expect(canvas(page)).toContainText('Link copied.')
  expect(await clipboard()).toContain('/node/')
})
