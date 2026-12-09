import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const shots = process.env.SHOTS_DIR

const ask = (page: Page) => page.getByRole('combobox', { name: /Ask a question/ })
const canvas = (page: Page) => page.getByTestId('canvas')
const log = (page: Page) => page.getByRole('log', { name: 'Conversation' })
const bar = (page: Page) => canvas(page).getByTestId('unsaved-bar')
const cell = (page: Page, suite: string, row: number) => canvas(page).getByRole('button', { name: new RegExp(`^${suite.replace('*', '\\*')} tag for row ${row}:`) })

async function attach(page: Page, name: string, text = 'sample bytes') {
  await expect(page.getByRole('button', { name: 'Attach a file' })).toBeEnabled()
  await page.getByTestId('attach-input').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) })
}

const chip = (page: Page) => page.getByTestId('attachment')

/** A table: attach it, then say to tag it. */
async function attachAndTag(page: Page, name: string, text?: string) {
  await attach(page, name, text)
  await chip(page).getByRole('button', { name: 'Tag against taxonomies' }).click()
}

/** Light and dark, wide and narrow. `again` re-opens what a resize or a theme change closes. */
async function shoot(page: Page, name: string, again?: () => Promise<unknown>) {
  if (!shots) return
  for (const width of [1440, 760]) {
    await page.setViewportSize({ width, height: 900 })
    for (const theme of ['light', 'dark']) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark')
      await again?.()
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${shots}/${name}-${theme}-${width}.png` })
      if (again) await page.keyboard.press('Escape')
    }
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await page.setViewportSize({ width: 1440, height: 900 })
}

test.use({ viewport: { width: 1440, height: 900 } })

test('attach a workbook, decide three tags, save, and take the files', async ({ page }) => {
  await page.goto('/')
  await attachAndTag(page, 'curriculum.xlsx')

  await expect(canvas(page).getByRole('tab', { name: 'Tagging: curriculum.xlsx' })).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByRole('progressbar')).toBeVisible()
  await expect(canvas(page)).toContainText('Charts are not copied exactly into the tagged file')
  await shoot(page, 'tag-running')
  await expect(canvas(page).getByTestId('tag-meta')).toContainText('12 rows tagged against ESCO and O*NET', { timeout: 15_000 })
  await expect(canvas(page).getByRole('progressbar')).toHaveCount(0)
  await shoot(page, 'tag-table')

  // Accept from the editor; Search again says why it is off.
  await cell(page, 'O*NET', 1).click()
  const editor = page.getByRole('dialog')
  await expect(editor.getByRole('button', { name: 'Search again' })).toBeDisabled()
  await expect(editor).toContainText('This server has not allowed model runs.')
  await shoot(page, 'tag-editor', async () => {
    if (!(await page.getByRole('dialog').isVisible())) await cell(page, 'O*NET', 1).click()
  })
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await cell(page, 'O*NET', 1).click()
  await editor.getByRole('button', { name: /^Accept Write or modify database queries/ }).click()
  await expect(bar(page)).toContainText('1 unsaved decision')
  // Focus comes back to the tag once the editor has closed.
  await expect(cell(page, 'O*NET', 1)).toBeFocused()

  // An alternative and a gap from the keyboard, then undo and redo.
  await cell(page, 'ESCO', 2).focus()
  await page.keyboard.press('2')
  await expect(cell(page, 'ESCO', 2)).toHaveAccessibleName(/perform data cleansing, Unsaved: Changed by you/)
  await page.keyboard.press('j')
  await expect(cell(page, 'ESCO', 3)).toBeFocused()
  await page.keyboard.press('k')
  await expect(cell(page, 'ESCO', 2)).toBeFocused()
  await cell(page, 'ESCO', 8).focus()
  await page.keyboard.press('g')
  await expect(bar(page)).toContainText('3 unsaved decisions')
  await page.keyboard.press('u')
  await expect(bar(page)).toContainText('2 unsaved decisions')
  await page.keyboard.press('g')
  await expect(bar(page)).toContainText('3 unsaved decisions')
  await page.keyboard.press('/')
  await expect(canvas(page).getByRole('searchbox', { name: 'Search rows' })).toBeFocused()

  // Staged edits survive another tab and a reload.
  await page.reload()
  await expect(bar(page)).toContainText('3 unsaved decisions')
  await expect(cell(page, 'ESCO', 8)).toHaveAccessibleName(/no tag, Unsaved: Gap \(you\)/)
  await shoot(page, 'tag-staged')

  await bar(page).getByRole('button', { name: 'Save decisions' }).click()
  await expect(bar(page)).toHaveCount(0)
  await expect(canvas(page).getByRole('status', { name: 'Last save' })).toContainText('Saved 3 decisions.')
  await expect(cell(page, 'ESCO', 2)).toHaveAccessibleName(/perform data cleansing, Changed by you/)

  // Downloads say they are being rebuilt, then list the four files.
  const menu = page.getByRole('menu')
  await canvas(page).getByRole('button', { name: 'Export' }).click()
  await expect(menu.getByRole('menuitem', { name: /^Review workbook/ })).toContainText('Updating…')
  await expect(menu.getByRole('menuitem', { name: /^Review workbook/ })).not.toContainText('Updating…', { timeout: 15_000 })
  for (const name of [/^Your file, unchanged/, /^Your file \+ tag columns/, /^Review workbook/, /^Gaps \(CSV\)/]) await expect(menu.getByRole('menuitem', { name })).toBeEnabled()
  await expect(menu.getByRole('menuitem')).toHaveCount(5)
  await expect(menu.getByRole('menuitem', { name: /^Your file \+ tag columns/ })).toContainText('Charts are not copied exactly into the tagged file')
  await page.keyboard.press('Escape')
  await shoot(page, 'tag-downloads', () => canvas(page).getByRole('button', { name: 'Export' }).click())

  await canvas(page).getByRole('button', { name: 'Export' }).click()
  const [tagged] = await Promise.all([page.waitForEvent('download'), menu.getByRole('menuitem', { name: /^Your file \+ tag columns/ }).click()])
  expect(tagged.suggestedFilename()).toMatch(/-tagged\.xlsx$/)

  // The table as CSV follows the filter.
  await canvas(page).getByRole('group', { name: 'Show rows' }).getByRole('button', { name: /^Changed by you/ }).click()
  await canvas(page).getByRole('button', { name: 'Export' }).click()
  const [csv] = await Promise.all([page.waitForEvent('download'), menu.getByRole('menuitem', { name: /^Table as CSV/ }).click()])
  const text = await readFile(await csv.path(), 'utf8')
  expect(text.split('\r\n')[0]).toContain('ESCO Tag,ESCO Tag id,ESCO Status')
  expect(text.trim().split('\r\n').length).toBeGreaterThan(1)
  expect(text.trim().split('\r\n').length).toBeLessThan(13)
})

test('filters narrow the rows, and accept all shown asks with a count', async ({ page }) => {
  await page.goto('/')
  await attachAndTag(page, 'curriculum.xlsx')
  await expect(canvas(page).getByTestId('tag-meta')).toContainText('rows tagged', { timeout: 15_000 })
  await canvas(page).getByRole('group', { name: 'Taxonomy' }).getByRole('button', { name: 'ESCO' }).click()
  await expect(canvas(page).getByRole('columnheader', { name: 'O*NET tag' })).toHaveCount(0)
  await canvas(page).getByRole('group', { name: 'Show rows' }).getByRole('button', { name: /^Needs review/ }).click()
  await expect(canvas(page).locator('tbody tr')).toHaveCount(3)
  await canvas(page).getByRole('button', { name: 'Accept all shown' }).click()
  await canvas(page).getByRole('button', { name: 'Accept 3 proposed tags? Click again' }).click()
  await expect(bar(page)).toContainText('3 unsaved decisions')
  await bar(page).getByRole('button', { name: 'Undo' }).click()
  await expect(bar(page)).toHaveCount(0)
  await canvas(page).getByRole('searchbox', { name: 'Search rows' }).fill('nothing like this')
  await expect(canvas(page)).toContainText('No rows match.')
})

test('an attached file waits for an instruction', async ({ page }) => {
  await page.goto('/')
  await attach(page, 'curriculum.xlsx')
  await expect(chip(page)).toContainText('table · 8 rows')
  await expect(chip(page).getByRole('button', { name: 'Map how these connect' })).toHaveCount(0)
  await expect(canvas(page).getByRole('tab')).toHaveCount(0)
  await ask(page).fill('map these')
  await ask(page).press('Enter')
  await expect(chip(page).getByRole('alert')).toContainText('table for tagging')
  await chip(page).getByRole('button', { name: 'Remove attachment' }).click()
  await expect(chip(page)).toHaveCount(0)
  await expect(log(page).getByText('curriculum.xlsx')).toHaveCount(0)
})

test('a .txt list can be mapped, and a refused file says why', async ({ page }) => {
  await page.goto('/')
  await attach(page, 'skills.txt', 'SQL\nPython\nstatistics\n')
  await expect(chip(page)).toContainText('list · 3 items')
  await expect(chip(page).getByRole('button', { name: 'Tag against taxonomies' })).toBeVisible()
  await expect(chip(page).getByRole('button', { name: 'Check our assumptions' })).toHaveCount(0)
  if (shots) await page.screenshot({ path: `${shots}/tag-list-offer.png` })
  await ask(page).fill('map these')
  await ask(page).press('Enter')
  await expect(canvas(page).getByRole('tab', { name: /^Market list/ })).toHaveAttribute('aria-selected', 'true')
  await expect(canvas(page).getByTestId('graph-counts')).toBeVisible()
  await expect(chip(page)).toHaveCount(0)
  await page.reload()
  await expect(canvas(page).getByRole('tab', { name: /^Market list/ })).toBeVisible()

  await attach(page, 'notes.docx')
  await expect(chip(page).getByRole('alert')).toHaveText('Upload a .txt, .csv, .xlsx or .json file.')
})

test('a two-column list with related_to offers to check the assumptions', async ({ page }) => {
  await page.goto('/')
  await attach(page, 'needs.csv', 'item,related_to\ndata analyst,SQL\nSQL,\n')
  await expect(chip(page)).toContainText('with your assumptions')
  await chip(page).getByRole('button', { name: 'Check our assumptions' }).click()
  await expect(canvas(page).getByRole('tab', { name: /^Market list/ })).toBeVisible()
})

test('a list can be tagged instead', async ({ page }) => {
  await page.goto('/')
  await attach(page, 'skills.txt', 'SQL\nPython\n')
  await chip(page).getByRole('button', { name: 'Tag against taxonomies' }).click()
  await expect(canvas(page).getByRole('tab', { name: 'Tagging: skills.csv' })).toBeVisible()
  await expect(log(page).getByTestId('artifact-card')).toHaveAttribute('data-kind', 'tag')

  // A closed tab is still reachable after a reload, though no server turn holds it.
  await canvas(page).getByRole('tab', { name: 'Tagging: skills.csv' }).press('Delete')
  await page.reload()
  await log(page).getByRole('button', { name: 'Open Tagging: skills.csv in the canvas' }).click()
  await expect(canvas(page).getByRole('tab', { name: 'Tagging: skills.csv' })).toBeVisible()
})

test('the sample card attaches a list with assumptions, ready to check', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /attach a sample list of needs/ }).click()
  await expect(chip(page)).toContainText('market-needs-uca.csv')
  await expect(chip(page)).toContainText('list · 12 items · with your assumptions')
  await chip(page).getByRole('button', { name: 'Check our assumptions' }).click()
  await expect(canvas(page).getByRole('heading', { name: 'Your assumptions checked' })).toBeVisible()
  // Jumping to the section moves the panel, never the app around it.
  await expect(page.getByText('Talent Angels', { exact: true })).toBeInViewport()
})
