import { expect, test } from '@playwright/test'

const shots = process.env.SHOTS_DIR

/** The composer is the only input; every test that types goes through it. */
const ask = (page: import('@playwright/test').Page) => page.getByRole('combobox', { name: /Ask a question/ })

test('landing: an example card prefills the composer and sends nothing', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask about any job or skill')
  await expect(page.getByRole('list', { name: 'Examples' }).getByRole('button')).toHaveCount(4)
  await page.getByRole('button', { name: /From one job to another/ }).click()
  await expect(ask(page)).toHaveValue('path from nurse to midwife in ESCO')
  // Still a new chat: the card filled the box, it did not send.
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('log')).not.toContainText('Working')
  if (shots) await page.screenshot({ path: `${shots}/redesign-p1-empty.png` })
})

test('/map?start= redirects to a new chat with the map command', async ({ page }) => {
  await page.goto('/map?start=object-oriented%20programming')
  await expect(page).toHaveURL(/\/\?q=%2Fmap%20object-oriented%20programming$/)
  await expect(ask(page)).toHaveValue('/map object-oriented programming')
})

test('/c/:id loads that conversation\'s turns', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.mockProfiles', '1'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Ana' }).click()
  await page.goto('/c/ana-2')
  const log = page.getByRole('log', { name: 'Conversation' })
  await expect(log).toContainText('path from data analyst to data scientist')
})

test('the rail switches conversation and highlights the active one', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.mockProfiles', '1'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Ana' }).click()
  await page.goto('/c/ana-1')
  const rail = page.getByRole('navigation', { name: 'Your conversations' })
  await expect(rail.getByRole('button', { name: 'compare web developer and software developer', exact: true })).toHaveAttribute('aria-current', 'page')

  await rail.getByRole('button', { name: 'path from data analyst to data scientist', exact: true }).click()
  await expect(page).toHaveURL(/\/c\/ana-2$/)
  await expect(page.getByRole('log')).toContainText('path from data analyst to data scientist')
  await expect(rail.getByRole('button', { name: 'path from data analyst to data scientist', exact: true })).toHaveAttribute('aria-current', 'page')

  // Delete is available on the row.
  await rail.getByRole('button', { name: /Delete conversation: path from data analyst/ }).click()
  await rail.getByRole('button', { name: 'Delete?' }).click()
  await expect(rail.getByRole('button', { name: 'path from data analyst to data scientist', exact: true })).toHaveCount(0)
})

test('the rail filter narrows the conversation list', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.mockProfiles', '1'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Ana' }).click()
  const rail = page.getByRole('navigation', { name: 'Your conversations' })
  await expect(rail.getByRole('button', { name: 'compare web developer and software developer', exact: true })).toBeVisible()
  await page.getByLabel('Filter conversations').fill('midwives')
  await expect(rail.getByRole('button')).toHaveCount(0)
  await expect(rail).toContainText('No conversation matches that filter.')
  await page.getByLabel('Filter conversations').fill('')
  await expect(rail.getByRole('button', { name: 'compare web developer and software developer', exact: true })).toBeVisible()
})

test('the Taxonomies sheet lists the five sources, and Propose builds the encoded issue URL', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __opened: string | null; open: (url?: string | URL) => Window | null }
    w.__opened = null
    w.open = (url?: string | URL) => {
      w.__opened = String(url)
      return null
    }
  })
  await page.goto('/')
  await page.getByTestId('health-chip').click()
  const sheet = page.getByRole('dialog', { name: 'Taxonomies' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByText('ESCO', { exact: true })).toBeVisible()
  await expect(sheet.getByText(/European Commission reuse terms/)).toBeVisible()
  await expect(sheet.getByRole('checkbox')).toHaveCount(5)
  await expect(sheet.getByRole('checkbox', { name: 'ESCO' })).toBeChecked()
  await expect(sheet.getByRole('checkbox', { name: 'JobTech' })).toBeChecked()
  await expect(sheet).toContainText('Reachable')
  if (shots) await page.screenshot({ path: `${shots}/redesign-p1-taxonomies.png` })

  await sheet.getByLabel('Name').fill('Trade certifications')
  await sheet.getByLabel('URL').fill('https://example.org/taxonomy')
  await sheet.getByLabel('Publisher').fill('Example Org')
  await sheet.getByLabel('License').fill('CC BY 4.0')
  await sheet.getByLabel('Gap it fills').fill('Certifications for Swedish trades')
  await sheet.getByLabel('Sample data link').fill('https://example.org/sample.csv')
  if (shots) await page.screenshot({ path: `${shots}/redesign-p1-taxonomies-propose.png` })
  await sheet.getByRole('button', { name: 'Prepare GitHub issue' }).click()

  const opened = await page.evaluate(() => (window as unknown as { __opened: string | null }).__opened)
  expect(opened).toBeTruthy()
  const u = new URL(opened as string)
  expect(`${u.origin}${u.pathname}`).toBe('https://github.com/LFX-Talent-Angels/TA-taxonomies/issues/new')
  expect(u.searchParams.get('title')).toBe('Propose taxonomy: Trade certifications')
  const body = u.searchParams.get('body') ?? ''
  expect(body).toContain('Name: Trade certifications')
  expect(body).toContain('Gap it fills: Certifications for Swedish trades')
  expect(body).toContain('Sample data: https://example.org/sample.csv')
  expect(body).toContain('Licensing is reviewed before anything is loaded')
})

test('Ctrl+\\ toggles the canvas, and it has a tab strip and a resize handle', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('complementary', { name: 'Rail' })).toBeVisible()
  await expect(page.getByTestId('canvas')).toHaveCount(0)

  await page.keyboard.press('Control+Backslash')
  const canvas = page.getByTestId('canvas')
  await expect(canvas).toBeVisible()
    await expect(canvas.getByRole('separator', { name: 'Resize canvas' })).toBeVisible()
  await expect(canvas).toContainText('Nothing open yet')

  await page.keyboard.press('Control+Backslash')
  await expect(page.getByTestId('canvas')).toHaveCount(0)
})

test('the canvas closes from its button', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('complementary', { name: 'Rail' })).toBeVisible()
  await page.getByRole('button', { name: 'Toggle canvas' }).click()
  await expect(page.getByTestId('canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Close canvas' }).click()
  await expect(page.getByTestId('canvas')).toHaveCount(0)
  // Focus comes back to the control that opened it.
  await expect(page.getByRole('button', { name: 'Toggle canvas' })).toBeFocused()
})

test('the canvas resizes from the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Toggle canvas' }).click()
  const canvas = page.getByTestId('canvas')
  await expect(canvas).toBeVisible()
  const before = (await canvas.boundingBox())?.width ?? 0
  const sep = canvas.getByRole('separator', { name: 'Resize canvas' })
  await sep.focus()
  await sep.press('ArrowLeft')
  const wider = (await canvas.boundingBox())?.width ?? 0
  expect(wider).toBeGreaterThan(before)
  await sep.press('Home')
  const narrowest = (await canvas.boundingBox())?.width ?? 0
  expect(narrowest).toBeLessThan(wider)
})

test('Ctrl+N starts a new chat', async ({ page }) => {
  await page.goto('/')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  await ask.fill('chef')
  await ask.press('Enter')
  await expect(page).toHaveURL(/\/c\/mock-session$/)
  await page.keyboard.press('Control+n')
  await expect(page).toHaveURL(/\/$/)
  await expect(ask).toHaveValue('')
})

test('the Taxonomies sheet keeps focus inside and gives it back', async ({ page }) => {
  await page.goto('/')
  const chip = page.getByTestId('health-chip')
  await chip.click()
  const sheet = page.getByRole('dialog', { name: 'Taxonomies' })
  await expect(sheet).toBeVisible()
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab')
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]')))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(chip).toBeFocused()
})

test('chat: a /map turn opens the canvas and the URL becomes the conversation', async ({ page }) => {
  await page.goto('/')
  await ask(page).fill('/map object-oriented programming')
  await ask(page).press('Enter')
  await expect(page).toHaveURL(/\/c\/mock-session$/)
  await expect(page.getByTestId('canvas').locator('canvas').first()).toBeVisible()
  await expect(page.getByTestId('artifact-card')).toContainText('21 nodes')
  if (shots) await page.screenshot({ path: `${shots}/redesign-p1-chat.png` })
})

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the canvas has no transition', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('complementary', { name: 'Rail' })).toBeVisible()
    await page.keyboard.press('Control+Backslash')
    const canvas = page.getByTestId('canvas')
    await expect(canvas).toBeVisible()
    const style = await canvas.evaluate((el) => {
      const s = getComputedStyle(el)
      return { duration: s.transitionDuration, animation: s.animationName }
    })
    expect(style.duration).toBe('0s')
    expect(style.animation).toBe('none')
  })
})

test('the header toggles the theme and the sidebar, and labels sample data', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Sample data' })).toBeVisible()

  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)

  const rail = page.getByRole('complementary', { name: 'Rail' })
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await expect(rail).toBeHidden()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Search taxonomies' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(rail).toBeHidden()
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await expect(rail).toBeVisible()
})

test('a greeting is labelled as Talent Angels, never as graph data', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox', { name: /Ask a question/ }).fill('hi')
  await page.keyboard.press('Enter')
  const log = page.getByRole('log', { name: 'Conversation' })
  await expect(log).toContainText('From Talent Angels')
  await expect(log).not.toContainText('From the graph')
})

test('a clarifying question offers quick replies that send', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox', { name: /Ask a question/ }).fill('skills')
  await page.keyboard.press('Enter')
  const quick = page.getByRole('group', { name: 'Quick replies' })
  await expect(quick.getByRole('button')).toHaveCount(4)
  await quick.getByRole('button', { name: 'data analyst' }).click()
  await expect(page.getByRole('log', { name: 'Conversation' })).toContainText('data analyst')
  await expect(quick).toHaveCount(0)
})

test('an engine that is down says how to start it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.settings.v1', JSON.stringify({ mock: false })))
  await page.route('http://127.0.0.1:8000/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('scripts/start-web.sh')
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
})

test('a graph that is down shows one banner with the fix', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.settings.v1', JSON.stringify({ mock: false })))
  await page.route('http://127.0.0.1:8000/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path !== '/v1/health') return route.fulfill({ status: 404, json: { detail: 'not found' } })
    return route.fulfill({ json: { status: 'degraded', neo4j_reachable: false, suites: [], llm_provider: 'none', llm_model: '', llm_error: null } })
  })
  await page.goto('/')
  const banner = page.getByRole('alert').filter({ hasText: 'graph database is not reachable' })
  await expect(banner).toContainText('docker restart ta-neo4j')
  await expect(banner.getByRole('button', { name: 'Try again' })).toBeVisible()
})
