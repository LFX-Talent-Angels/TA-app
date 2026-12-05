import { expect, test, type Page } from '@playwright/test'

// Needs the real API: TA_LIVE=1 npx playwright test -c playwright.live.config.ts
test.skip(!process.env.TA_LIVE, 'live API only')

const shots = process.env.SHOTS_DIR

/** Collects console errors, failed requests and 4xx/5xx responses so a test can assert there are none. */
function watch(page: Page) {
  const bad: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') bad.push(`console: ${m.text()}`) })
  page.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`))
  page.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && bad.push(`failed: ${r.method()} ${r.url()} ${r.failure()?.errorText}`))
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()}: ${r.request().method()} ${r.url()}`) })
  return bad
}

test('Settings shows 5/5 reachable', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/settings')
  await expect(page.getByTestId('suite-health').getByRole('listitem')).toHaveCount(5)
  await expect(page.getByTestId('suite-health')).not.toContainText('unreachable')
  await expect(page.getByTestId('health-chip')).toContainText('5/5 taxonomies')
  await expect(page.getByTestId('health-chip')).not.toContainText('sample data')
  expect(bad).toEqual([])
})

test('Chat: chef, pick a BLS candidate, follow-up in the same session, history after reload', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/chat')
  await page.getByLabel('Ask a question').fill('chef')
  await page.getByRole('button', { name: 'Ask' }).click()
  const log = page.getByRole('log', { name: 'Conversation' })
  const picker = log.getByRole('group', { name: /Which one do you mean\? BLS/ })
  await expect(picker).toBeVisible({ timeout: 60_000 })
  await expect(log.getByText(/From the graph|Written by the model/).first()).toBeVisible()
  await expect(page).toHaveURL(/session=/)
  const session = new URL(page.url()).searchParams.get('session')
  if (shots) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `${shots}/live-chat.png`, fullPage: true })
  }

  await picker.getByRole('button', { name: /Chefs and Head Cooks/ }).click()
  await expect(log.getByText('Chefs and Head Cooks (BLS)')).toBeVisible()
  await expect(log).toContainText('Chefs and Head Cooks', { timeout: 60_000 })
  expect(new URL(page.url()).searchParams.get('session')).toBe(session)

  await page.reload()
  await expect(log.getByText('Chefs and Head Cooks').first()).toBeVisible({ timeout: 30_000 })
  await expect(log.getByText('chef', { exact: true }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Erase' }).click()
  await page.getByRole('button', { name: 'Erase conversation' }).click()
  await expect(page.getByRole('button', { name: 'chef', exact: true })).toBeVisible()
  await page.goto(`/chat?session=${session}`)
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 })
  expect(bad.filter((b) => !b.startsWith('404') && !b.includes('404 (Not Found)'))).toEqual([])
})

test('Search and node card: software developer, BLS wage facts', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search or jump to' }).fill('software developer')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/BLS/).first()).toBeVisible({ timeout: 60_000 })
  await dialog.locator('[cmdk-group]').filter({ hasText: /^BLS/ }).getByRole('option', { name: /Software Developers/ }).click()
  await expect(page).toHaveURL(/\/node\/bls%3Aoccupation%3A15-1252$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Software Developers' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Median annual wage')).toBeVisible()
  await expect(page.getByText(/\(BLS, May 20\d\d\)/).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Direct links' }).getByRole('link').first()).toBeVisible()
  await expect(page.getByText('Only the basic record')).toHaveCount(0)
  expect(bad).toEqual([])
})

test('Map: start id, 21 nodes, expand one', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/map?start=esco%3Askill%3A5b9cde20-f1b9-4adc-bfb3-dbf70b14138d&depth=2&breadth=4')
  await expect(page.getByTestId('graph-counts')).toContainText('21 nodes', { timeout: 60_000 })
  await expect(page.locator('canvas').first()).toBeVisible()
  await page.getByRole('button', { name: 'Nodes', exact: true }).click()
  await page.getByRole('listbox', { name: 'Nodes' }).getByRole('option').last().click()
  await page.getByRole('button', { name: 'Expand from here' }).click()
  await expect(page.getByTestId('graph-counts')).not.toContainText(/^21 nodes/, { timeout: 60_000 })
  await page.waitForTimeout(600)
  if (shots) await page.screenshot({ path: `${shots}/live-map.png`, fullPage: true })
  expect(bad).toEqual([])
})

test('Map route: web developer to software developer', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/map?route_from=web%20developer&route_to=software%20developer&suites=esco')
  await expect(page.getByTestId('graph-counts')).toContainText('route is highlighted', { timeout: 60_000 })
  await page.getByRole('button', { name: 'Nodes', exact: true }).click()
  await expect(page.getByRole('listbox', { name: 'Nodes' }).getByRole('option', { name: /^1\. / })).toBeVisible()
  await expect(page.getByRole('listbox', { name: 'Nodes' }).getByRole('option', { name: /^3\. / })).toBeVisible()
  expect(bad).toEqual([])
})

test('Next: marketing principles in ESCO', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/next?skill=marketing%20principles&suites=esco')
  await expect(page.getByRole('region', { name: 'Legend' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('region', { name: 'Taxonomy status' })).toContainText('ESCO: Found')
  await expect(page.locator('canvas').first()).toBeVisible()
  expect(bad).toEqual([])
})

test('Path: web developer to software developer, then data analyst to data scientist', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/path?from=web%20developer&to=software%20developer&suites=esco')
  await expect(page.getByRole('region', { name: 'Skill gap' })).toBeVisible({ timeout: 90_000 })
  await expect(page.getByRole('region', { name: 'Routes' }).getByRole('listitem').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Learning order' })).toContainText('Step 1', { timeout: 60_000 })
  await page.waitForTimeout(300)
  if (shots) await page.screenshot({ path: `${shots}/live-path.png`, fullPage: true })

  // "Show on map" must open a real route (route mode reads names, not ids).
  await page.getByRole('link', { name: 'Show on map' }).click()
  await expect(page.getByTestId('graph-counts')).toContainText('route is highlighted', { timeout: 60_000 })

  // An ambiguous side goes to the picker, and picking re-runs the path.
  await page.goto('/path?from=chef&to=software%20developer&suites=esco,bls')
  const picker = page.getByRole('group', { name: /Which one do you mean\? BLS/ })
  await expect(picker).toBeVisible({ timeout: 90_000 })
  await picker.getByRole('button', { name: /Chefs and Head Cooks/ }).click()
  await expect(page).toHaveURL(/suites=bls/)
  await expect(page.getByRole('tabpanel')).not.toContainText('Which one do you mean', { timeout: 90_000 })

  await page.goto('/path?from=data%20analyst&to=data%20scientist')
  await expect(page.getByRole('tablist', { name: 'Taxonomy' })).toBeVisible({ timeout: 90_000 })
  await expect(page.getByRole('tabpanel')).toBeVisible()
  expect(bad).toEqual([])
})

test('Market list: example, four picks, links 3 to 4 and connectors 10 to 17', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/market?example=1')
  await page.getByRole('button', { name: 'Map my list' }).click()
  await expect(page.getByLabel('Summary')).toContainText('Connectors', { timeout: 120_000 })
  await expect(page.getByLabel('Summary')).toContainText('10')

  const unclear = page.getByRole('region', { name: 'Unclear items' })
  const pick = async (item: string, group: RegExp, label: RegExp) => {
    await unclear.locator('summary').filter({ hasText: new RegExp(`^${item}\\s`) }).click()
    await unclear.getByRole('group', { name: group }).getByRole('button', { name: label }).first().click()
  }
  await pick('data analyst', /SFIA for data analyst/, /Data analytics/)
  await pick('database administrator', /O\*NET for database administrator/, /Database Administrators/)
  await pick('web developer', /O\*NET for web developer/, /Web Developers/)
  await pick('SQL', /JobTech for SQL/, /SQL, frågespråk/)
  await expect(page.getByRole('button', { name: /Re-run with 4 picks/ })).toBeVisible()

  const sent = page.waitForRequest((r) => r.url().includes('/discover') && (r.postData() ?? '').includes('picks":["'))
  await page.getByRole('button', { name: /Re-run with 4 picks/ }).click()
  const picks = (JSON.parse((await sent).postData() ?? '{}') as { picks: string[] }).picks.sort()
  expect(picks).toEqual([
    'SQL=jobtech:skill:Xnmr_kYS_YKY', 'data analyst=sfia:skill:DAAN',
    'database administrator=onet:occupation:15-1242.00', 'web developer=onet:occupation:15-1254.00',
  ].sort())
  await expect(page.getByTestId('delta')).toContainText('links 3 → 4', { timeout: 120_000 })
  await expect(page.getByTestId('delta')).toContainText('connectors 10 → 17')
  await page.evaluate(() => window.scrollTo(0, 0))
  if (shots) await page.screenshot({ path: `${shots}/live-market.png`, fullPage: true })
  expect(bad).toEqual([])
})

test('Tagging: uca-curriculum, rows 15-17, runs to done with a summary', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/tagging')
  await page.getByLabel('Project folder').fill('uca-curriculum')
  await page.getByLabel('Rows (optional)').fill('15-17')
  await page.getByRole('button', { name: 'Start tagging' }).click()
  await expect(page.getByTestId('job-status')).toBeVisible({ timeout: 30_000 })
  await expect(page).toHaveURL(/job=/)
  await expect(page.getByTestId('job-status')).toHaveText('done', { timeout: 90_000 })
  const result = page.getByRole('region', { name: 'Result' })
  await expect(result).toContainText('Summary for uca-curriculum')
  await expect(result.getByRole('table')).toBeVisible()
  await expect(result).not.toContainText('/private')
  await page.waitForTimeout(800)
  if (shots) await page.screenshot({ path: `${shots}/live-tagging.png`, fullPage: true })
  expect(bad).toEqual([])
})

test('Chat matches the terminal: compare, successors, pay, a numbered pick, /map and /help', async ({ page }) => {
  test.setTimeout(300_000)
  const bad = watch(page)
  await page.goto('/chat')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  const log = page.getByRole('log', { name: 'Conversation' })
  const say = async (text: string) => {
    await ask.fill(text)
    await ask.press('Enter')
  }

  await say('compare web developer and software developer in ESCO')
  await expect(log).toContainText('shared skills', { timeout: 120_000 })
  await expect(log).not.toContainText('clarify')
  await page.evaluate(() => window.scrollTo(0, 0))
  if (shots) await page.screenshot({ path: `${shots}/chat-compare.png` })

  await say('show me what comes after marketing principles')
  await expect(log.getByTestId('chat-output').getByRole('link', { name: 'Open in What comes next' })).toBeVisible({ timeout: 120_000 })
  await expect(log.getByTestId('chat-output').locator('canvas').first()).toBeVisible()

  await say('what is the pay and outlook for software developers in BLS?')
  await expect(log).toContainText('$135,980', { timeout: 120_000 })

  await say('path from nurse to midwife in ESCO')
  await expect(log).toContainText('Pick the one you mean', { timeout: 120_000 })
  await expect(log.getByText('Pick by typing its number')).toBeVisible()
  await say('4')
  await expect(log).toContainText('Bound nurse responsible for general care', { timeout: 60_000 })

  await say('/map use object-oriented programming --depth 2 --breadth 4')
  await expect(log).toContainText('21 nodes, 50 links', { timeout: 120_000 })
  await expect(log.getByTestId('chat-output').getByRole('link', { name: 'Open in Map' })).toBeVisible()

  await say('/help')
  await expect(log.getByText('Commands', { exact: true })).toBeVisible()

  await ask.fill('/su')
  await expect(page.getByRole('listbox', { name: 'Commands' }).getByRole('option', { name: /\/successors/ })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/chat-slash.png` })
  expect(bad).toEqual([])
})

test('Settings: model section shows the server model, a key that is set, and a Test works', async ({ page }) => {
  const bad = watch(page)
  await page.goto('/settings')
  await expect(page.getByLabel('Provider')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('key-status')).toContainText('A key is set')
  await expect(page.getByLabel('API key')).toHaveValue('')
  await expect(page.locator('body')).not.toContainText(/sk-[A-Za-z0-9]{10,}/)
  await page.getByRole('button', { name: 'Test' }).click()
  await expect(page.getByRole('status').filter({ hasText: /Works|Did not work/ })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('status').filter({ hasText: 'Works' })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/settings-model.png`, fullPage: true })
  expect(bad).toEqual([])
})

test('Chat: a reloaded conversation redraws its inline graph, and Stop cancels a turn', async ({ page }) => {
  test.setTimeout(180_000)
  const bad = watch(page)
  await page.goto('/chat')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  const log = page.getByRole('log', { name: 'Conversation' })
  await ask.fill('/map use object-oriented programming --depth 2 --breadth 4')
  await ask.press('Enter')
  await expect(log.getByTestId('chat-output').locator('canvas').first()).toBeVisible({ timeout: 120_000 })
  await page.reload()
  await expect(log.getByTestId('chat-output').locator('canvas').first()).toBeVisible({ timeout: 30_000 })
  await expect(log.getByText('/map use object-oriented programming')).toBeVisible()

  await ask.fill('what is the pay and outlook for software developers in BLS?')
  await ask.press('Enter')
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(log.getByText('Stopped. Nothing was written.')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('button', { name: 'Ask' })).toBeVisible()
  expect(bad).toEqual([])
})

test('Profiles: two people, separate memory and conversations', async ({ page }) => {
  test.skip(!process.env.TA_LIVE_PROFILES, 'needs the API in TA_AUTH_MODE=local')
  test.setTimeout(240_000)
  const bad = watch(page)
  const tag = String(Date.now()).slice(-6)
  const ana = `Ana${tag}`
  const bo = `Bo${tag}`
  // Start without a remembered profile, once (an init script runs on every page load).
  await page.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('cleared')) {
        localStorage.removeItem('ta.profile.v1')
        sessionStorage.setItem('cleared', '1')
      }
    } catch { /* ignore */ }
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Who.s using Talent Angels/ })).toBeVisible({ timeout: 30_000 })
  if (shots) await page.screenshot({ path: `${shots}/profiles.png` })
  const add = async (name: string) => {
    await page.getByRole('button', { name: 'Add profile' }).click()
    await page.getByLabel('Name for the new profile').fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('button', { name: new RegExp(`Profile menu, signed in as ${name}`) })).toBeVisible({ timeout: 30_000 })
  }

  // Ana says what she does, and picks the match.
  await add(ana)
  await page.goto('/chat')
  const ask = page.getByRole('combobox', { name: /Ask a question/ })
  const log = page.getByRole('log', { name: 'Conversation' })
  await ask.fill("I'm a data analyst")
  await ask.press('Enter')
  await expect(log.getByText(/Pick|pick|which/i).first()).toBeVisible({ timeout: 120_000 })
  await ask.fill('1')
  await ask.press('Enter')
  await expect(log.getByText('1', { exact: true }).first()).toBeVisible()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: new RegExp(`Profile menu, signed in as ${ana}`) }).click()
  await page.getByRole('menuitem', { name: 'Your memory' }).click()
  await expect(page.getByRole('heading', { name: 'What you have told it' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Facts' })).toContainText(/data analyst/i, { timeout: 30_000 })
  await expect(page.getByRole('region', { name: 'Conversations' }).getByRole('link').first()).toContainText("I'm a data analyst")
  if (shots) await page.screenshot({ path: `${shots}/memory.png`, fullPage: true })
  await page.goto('/chat')
  await expect(page.getByRole('navigation', { name: 'Your conversations' }).getByRole('button', { name: /^I'm a data analyst/ })).toBeVisible({ timeout: 30_000 })
  if (shots) await page.screenshot({ path: `${shots}/chat-sidebar.png` })

  // Bo sees none of it.
  await page.getByRole('button', { name: new RegExp(`Profile menu, signed in as ${ana}`) }).click()
  await page.getByRole('menuitem', { name: 'Switch profile' }).click()
  await add(bo)
  await page.goto('/memory')
  await expect(page.getByRole('region', { name: 'Facts' })).toContainText('Nothing yet', { timeout: 30_000 })
  await expect(page.getByRole('region', { name: 'Facts' })).not.toContainText('Current job')
  await expect(page.getByRole('region', { name: 'Conversations' })).toContainText('None yet')
  await page.goto('/chat')
  await expect(page.getByRole('navigation', { name: 'Your conversations' })).toContainText('Your conversations will show up here', { timeout: 30_000 })
  expect(bad.filter((b) => !b.includes('404 (Not Found)') && !b.startsWith('404'))).toEqual([])
})
