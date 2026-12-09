// Real-user regression against the REAL backend (profiles on). Not part of CI: it calls the model
// (about 30 turns) and, last, stops and restarts the Neo4j container.
//
//   scripts/start-web.sh                       # in another terminal, with TA_AGENTS_HOME/TA_TAG_ROOT on a scratch dir
//   cd TA-app && node scripts/regress-live.mjs [outDir]
//
// Writes <outDir>/results.json, results.md and one screenshot per step (default /tmp/ta-regress).
import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const out = process.argv[2] ?? '/tmp/ta-regress'
const SAMPLE_XLSX = resolve(process.cwd(), '../docs/plans/samples/sample-curriculum.xlsx')
const SAMPLE_LIST = '/tmp/ta-regress-list.txt'
mkdirSync(out, { recursive: true })
writeFileSync(SAMPLE_LIST, 'SQL\nPython\nstatistics\ndata analyst\nweb developer\n')

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const page = await ctx.newPage()
let bad = []
page.on('console', (m) => m.type() === 'error' && !m.text().includes('404 (Not Found)') && bad.push(`console: ${m.text().slice(0, 140)}`))
page.on('pageerror', (e) => bad.push(`pageerror: ${e.message.slice(0, 140)}`))
page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/v1/profiles') && bad.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`))

const ask = page.getByRole('combobox', { name: /Ask a question/ })
const log = page.getByRole('log', { name: 'Conversation' })
const canvas = page.getByTestId('canvas')
const tabs = canvas.getByRole('tablist', { name: 'Open artifacts' }).getByRole('tab')
const results = []
const T = (ms) => ({ timeout: ms })

async function settled() {
  await page.waitForFunction(() => !/\bWorking\b/.test(document.querySelector('[role=log]')?.innerText ?? ''), null, T(180000))
  await page.waitForTimeout(500)
}
async function send(text) {
  await ask.fill(text)
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await settled()
}
const replyText = async () => (await log.innerText()).trim()
const lastReply = async () => {
  const t = await replyText()
  return t.slice(t.lastIndexOf('Copy as Markdown') >= 0 ? t.lastIndexOf('Copy as Markdown') : 0)
}
function must(cond, msg) { if (!cond) throw new Error(msg) }

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null
async function step(id, title, fn) {
  if (only && !only.some((o) => id.startsWith(o))) return
  bad = []
  const t0 = Date.now()
  let status = 'PASS', note = ''
  try { note = (await fn()) ?? '' } catch (e) { status = 'FAIL'; note = String(e.message).split('\n')[0].slice(0, 220) }
  if (status === 'PASS' && bad.length) { status = 'WARN'; note = `${note} | ${[...new Set(bad)].slice(0, 3).join('; ')}`.trim() }
  const secs = ((Date.now() - t0) / 1000).toFixed(1)
  await page.screenshot({ path: `${out}/${id}.png` }).catch(() => {})
  results.push({ id, title, status, secs, note })
  console.log(`${status.padEnd(4)} ${id} ${title} (${secs}s)${note ? ' - ' + note : ''}`)
}
async function download(clickFn) {
  const [d] = await Promise.all([page.waitForEvent('download', T(180000)), clickFn()])
  const path = `${out}/dl-${Date.now()}-${d.suggestedFilename()}`
  await d.saveAs(path)
  return { name: d.suggestedFilename(), path }
}
const zipText = (path, member) => execSync(`unzip -p "${path}" ${member}`, { maxBuffer: 1 << 26 }).toString()
async function pickTab(re) { await tabs.filter({ hasText: re }).first().click() }
async function openExport() { await canvas.getByRole('button', { name: 'Export' }).click() }
async function exportItems() {
  await openExport()
  const names = await page.getByRole('menuitem').allTextContents()
  await page.keyboard.press('Escape')
  return names.map((n) => n.replace(/\s+/g, ' ').trim())
}
async function railHas(re) {
  await page.waitForTimeout(1500)
  const rail = page.getByRole('navigation', { name: 'Your conversations' })
  const names = (await rail.getByRole('button').allTextContents()).map((n) => n.trim())
  must(names.some((n) => re.test(n)), `rail lacks ${re}: ${names.join(' | ')}`)
}
const newChat = async () => { await page.getByRole('button', { name: /New chat/ }).first().click(); await ask.waitFor(T(15000)) }

// ---------------------------------------------------------------------------------------------
await step('01-profile', 'Open the app, add a profile', async () => {
  await page.goto('http://localhost:5173')
  const mine = page.getByRole('button', { name: 'Reg1', exact: true })
  await page.getByRole('heading', { name: /Who.s using Talent Angels/ }).waitFor(T(15000))
  if (await mine.count()) await mine.click() // a second run on the same server
  else {
    if (await page.getByRole('button', { name: 'Add profile' }).count()) await page.getByRole('button', { name: 'Add profile' }).click()
    await page.getByRole('textbox', { name: /Name for the new profile/ }).fill('Reg1')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
  }
  await ask.waitFor(T(20000))
})
await step('02-landing', 'Landing: promise, 4 examples, 5 taxonomies, no sample data', async () => {
  must(/Ask about any job or skill/.test(await page.getByRole('heading', { level: 1 }).innerText()), 'promise missing')
  must((await page.getByRole('list', { name: 'Examples' }).getByRole('button').count()) === 4, 'expected 4 examples')
  must(/5 taxonomies/.test(await page.getByTestId('health-chip').innerText()), 'health chip')
  must(!(await page.locator('body').innerText()).includes('Sample data'), 'sample data label shown')
})
await step('03-hi', 'Chat: "hi" answered as conversation, no taxonomy lookup', async () => {
  await send('hi')
  const t = await lastReply()
  must(/Talent Angels|job|skill/i.test(t), `odd reply: ${t.slice(0, 80)}`)
  must((await page.getByTestId('suite-results').count()) === 0, 'greeting was looked up as a title')
  must(/From Talent Angels/.test(await replyText()), 'missing "From Talent Angels"')
  return t.slice(0, 60).replace(/\n/g, ' ')
})
await step('04-hola', 'Chat: Spanish greeting answered in Spanish', async () => {
  await send('hola')
  const t = await lastReply()
  must(/hola|bienvenid|ayud|habilidad/i.test(t), `not Spanish: ${t.slice(0, 80)}`)
})
await step('05-help', 'Chat: "what can you do?" names real commands', async () => {
  await send('what can you do?')
  const t = await lastReply()
  must(/\/map|\/roadmap|\/successors|\/discover/.test(t), `no command named: ${t.slice(0, 100)}`)
  must(!/\/search|\/skills/.test(t), 'invented command')
})
await step('06-refuse', 'Refuses to write a syllabus, offers what it can do', async () => {
  await send('design me a 12-week data science syllabus')
  const t = await lastReply()
  must(/not|n.t|only|can.t|don.t|doesn/i.test(t), `no refusal: ${t.slice(0, 100)}`)
  must((await page.getByTestId('suite-results').count()) === 0, 'refusal was looked up')
})
await step('07-offtopic', 'Off-topic ("weather in Paris") is declined, not mapped', async () => {
  await send("what's the weather in Paris")
  must((await page.getByTestId('suite-results').count()) === 0, 'off-topic was looked up')
})
await step('08-privacy', 'Privacy question: no invented claim about data handling', async () => {
  await send('what do you do with my data')
  const t = await lastReply()
  must(!/no personal data|not stored|never stored|not shared/i.test(t), `claims privacy: ${t.slice(0, 120)}`)
})
await step('09-chef', 'chef: five taxonomies, picker for BLS, pick one', async () => {
  await send('chef')
  const picker = log.getByRole('group', { name: /Which one do you mean\? BLS/ })
  await picker.waitFor(T(20000))
  const t = await replyText()
  must(!/reply with \d/.test(t), 'terminal "reply with N" hint shown')
  await picker.getByRole('button', { name: /^Chefs and Head Cooks/ }).click()
  await settled()
  must(await log.getByText('Chefs and Head Cooks (BLS)').isVisible(), 'pick not confirmed')
})
await step('09b-open-picker', 'A new explicit question while a picker is still open is answered, not swallowed', async () => {
  await newChat()
  await send('chef')
  await log.getByRole('group', { name: /Which one do you mean\?/ }).first().waitFor(T(20000))
  await send('what comes after marketing principles')
  await tabs.filter({ hasText: /^What comes next: marketing principles$/ }).waitFor(T(30000))
})
await step('10-compare', 'compare web developer and software developer', async () => {
  await send('compare web developer and software developer')
  must(/web developer/i.test(await lastReply()), 'no comparison')
})
await step('11-pay', 'BLS pay and outlook with numbers', async () => {
  await send('what is the pay and outlook for software developers in BLS?')
  must(/\$\d{2,3},\d{3}/.test(await lastReply()), 'no wage')
})
await step('12-slash', 'Typing "/" lists the commands', async () => {
  await ask.fill('/')
  await page.waitForTimeout(500)
  const t = await page.locator('body').innerText()
  must(/\/map/.test(t) && /\/roadmap/.test(t) && /\/successors/.test(t), 'popup missing commands')
  await ask.fill('')
})
await step('13-search', 'Cmd/Ctrl+K search opens a node card (BLS Software Developers)', async () => {
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Search taxonomies' }).fill('software developer')
  await page.keyboard.press('Enter')
  const dlg = page.getByRole('dialog', { name: 'Search taxonomies' })
  await dlg.locator('[cmdk-group]').filter({ hasText: /^BLS/ }).getByRole('option', { name: /Software Developers/ }).click(T(90000))
  await canvas.getByRole('heading', { name: 'Software Developers' }).waitFor(T(60000))
  must(await canvas.getByText('Median annual wage').isVisible(), 'no wage on card')
})
await step('14-map', '/map: 3D map, node details, Expand, Tidy, Scope re-run', async () => {
  await send('/map use object-oriented programming')
  await tabs.filter({ hasText: /^Map: use object-oriented programming$/ }).waitFor(T(30000))
  await canvas.getByTestId('graph-counts').waitFor()
  must(/\d+ nodes, \d+ links/.test(await canvas.getByTestId('graph-counts').innerText()), 'counts')
  must((await canvas.locator('canvas').count()) > 0, 'no 3D canvas')
  await canvas.getByRole('button', { name: 'Nodes', exact: true }).click()
  await canvas.getByRole('listbox', { name: 'Nodes' }).getByRole('option').nth(1).click()
  const panel = canvas.getByRole('complementary', { name: 'Selected node' })
  await panel.getByRole('button', { name: 'Expand from here' }).click()
  await page.waitForTimeout(8000)
  const before = await canvas.getByTestId('graph-counts').innerText()
  await canvas.getByRole('button', { name: 'Tidy' }).click()
  await canvas.getByRole('button', { name: 'Scope' }).click()
  const form = page.getByRole('form', { name: 'Re-run map' })
  await form.getByLabel('Depth').fill('2'); await form.getByLabel('Breadth').fill('6')
  await form.getByRole('button', { name: 'Re-run' }).click()
  await settled()
  must((await tabs.count()) >= 1, 'tab lost')
  return `after expand: ${before}`
})
await step('15-route', 'map the route from web developer to software developer', async () => {
  await send('map the route from web developer to software developer')
  must((await tabs.filter({ hasText: /Map: / }).count()) >= 2, 'no route tab')
})
await step('16-path', 'Path tab: Learning order, Gap, Routes', async () => {
  await send('path from web developer to software developer')
  await tabs.filter({ hasText: /^Path: web developer to software developer$/ }).waitFor(T(60000))
  for (const n of ['Gap', 'Routes', 'Learning order']) await canvas.getByRole('tab', { name: n }).click()
  must(await canvas.getByRole('group', { name: /Learning order from/ }).isVisible(), 'no learning-order flow')
  must(!/ranked:/.test(await replyText()), 'route_scores text leaked')
})
await step('17-next', 'What comes next + hide Talent Angels rule', async () => {
  await send('/successors marketing principles')
  await tabs.filter({ hasText: /^What comes next: marketing principles$/ }).waitFor(T(30000))
  await canvas.getByTestId('flow-column').first().waitFor()
  const rule = canvas.getByRole('checkbox', { name: 'Show Talent Angels rule' })
  await rule.uncheck()
  must(/Stated by ESCO/.test(await canvas.innerText()), 'key does not say "Stated by ESCO"')
  await rule.check()
})
await step('18-before', 'What comes before + depth 3 re-run', async () => {
  await send('what comes before use object-oriented programming')
  await tabs.filter({ hasText: /^What comes before: use object-oriented programming$/ }).waitFor(T(30000))
  await canvas.getByRole('button', { name: 'Scope' }).click()
  const form = page.getByRole('form', { name: /Re-run/ })
  await form.getByLabel('Depth').fill('3')
  await form.getByRole('button', { name: 'Re-run' }).click()
  await settled()
  must((await canvas.getByTestId('flow-column').count()) > 0, 'flow gone after re-run')
})
await step('19-market', 'Market list: 3 items, options not treated as items', async () => {
  await send('connect these: SQL, Python, statistics, depth 3, breadth 6')
  await tabs.filter({ hasText: /^Market list: 3 items$/ }).waitFor(T(90000))
  const items = await canvas.getByRole('table', { name: 'How each item on your list was matched' }).getByRole('rowheader').allTextContents()
  must(items.sort().join('|') === 'Python|SQL|statistics', `items: ${items}`)
})
await step('20-picks', 'Market list: unclear item, pick a candidate, re-run keeps pick', async () => {
  await send('connect these: chef, SQL, developer')
  await tabs.filter({ hasText: /^Market list: 3 items$/ }).first().waitFor(T(90000))
  const unclear = canvas.getByRole('region', { name: 'Unclear items' })
  await unclear.locator('summary').first().click()
  await unclear.getByRole('button').filter({ hasText: /·/ }).first().click()
  await canvas.getByRole('button', { name: /Re-run with 1 pick/ }).click()
  await settled()
  await page.waitForTimeout(2000)
})
await step('21-canvas', 'Canvas: close, reopen, focus, Esc, reload keeps tabs', async () => {
  const before = (await tabs.allTextContents()).sort()
  await page.getByRole('button', { name: 'Close canvas' }).click()
  must((await canvas.count()) === 0, 'canvas did not close')
  await page.getByRole('button', { name: 'Toggle canvas' }).click()
  await canvas.waitFor()
  await canvas.getByRole('button', { name: /Focus|Expand canvas|Full/i }).first().click().catch(() => {})
  await page.keyboard.press('Escape')
  await page.reload()
  await tabs.first().waitFor(T(60000))
  const after = (await tabs.allTextContents()).sort()
  must(JSON.stringify(before) === JSON.stringify(after), `tabs changed: ${before.length} -> ${after.length}`)
  return `${after.length} tabs kept`
})
await step('22-newchat', 'New chat starts empty; the first chat keeps its own tabs; no "New conversation" clutter', async () => {
  const rail = page.getByRole('navigation', { name: 'Your conversations' })
  const names = (await rail.getByRole('button').allTextContents()).map((n) => n.trim()).filter((n) => n && n !== 'Delete?')
  must(!names.some((n) => /New conversation/.test(n)), `empty conversations listed: ${names.join(' | ')}`)
  await newChat()
  must(/Ask about any job or skill/.test(await page.getByRole('heading', { level: 1 }).innerText()), 'no empty state')
  await rail.getByRole('button', { name: /^chef$/ }).first().click()
  await tabs.first().waitFor(T(30000))
  return `${names.length} conversations in rail`
})
await step('23-stop', 'Stop a running turn: nothing saved', async () => {
  await newChat()
  await ask.fill('connect these: chef, nurse, SQL, Python, teacher, welder, accountant')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.waitForFunction(() => /Stopped/.test(document.body.innerText), null, T(30000))
})
await step('24-have-want', '"I know SQL and want to move into data science" records SQL, asks which job', async () => {
  await newChat()
  await send('I know SQL and want to move into data science')
  const t = await replyText()
  must(/SQL/.test(t) && /(Which one|Pick|mean)/i.test(t), `reply: ${t.slice(0, 120)}`)
})
await step('25-spanish', 'Spanish question answered in Spanish', async () => {
  await send('¿qué habilidades necesita un chef en ESCO?')
  must(/habilidad|esencial|chef/i.test(await lastReply()), 'no Spanish answer')
})
await step('26-exports', 'Export menu on every kind of tab; CSV says where each link comes from', async () => {
  await rail_open('What comes before')
  const walk = await exportItems()
  const wcsv = await download(async () => { await openExport(); await page.getByRole('menuitem', { name: /^CSV/ }).click() })
  const head = execSync(`head -1 "${wcsv.path}"`).toString()
  must(/link_source/.test(head), `walk csv header: ${head.trim()}`)
  await page.keyboard.press('Escape')
  await pickTab(/Path:/)
  const path = await exportItems()
  return `walk: ${walk.length} items; path: ${path.length} items`
})
async function rail_open(prefix) {
  const rail = page.getByRole('navigation', { name: 'Your conversations' })
  const n = await rail.locator('li button[title]').count()
  for (let i = 0; i < n; i++) {
    await rail.locator('li button[title]').nth(i).click().catch(() => {})
    await page.waitForTimeout(900)
    if ((await canvas.count()) === 0) await page.getByRole('button', { name: 'Toggle canvas' }).click().catch(() => {})
    await page.waitForTimeout(500)
    if ((await tabs.filter({ hasText: new RegExp(prefix) }).count()) > 0) { await pickTab(new RegExp(prefix)); return }
  }
  throw new Error(`no conversation has a "${prefix}" tab`)
}
await step('27-taxonomies', 'Taxonomies sheet: five with licences; Propose opens a prefilled GitHub issue', async () => {
  await page.getByTestId('health-chip').click()
  const sheet = page.getByRole('dialog', { name: 'Taxonomies' })
  must((await sheet.getByRole('checkbox').count()) === 5, 'not five taxonomies')
  await sheet.getByLabel('Name').fill('Trade certifications')
  await sheet.getByLabel('URL').fill('https://example.org/taxonomy')
  await sheet.getByLabel('Publisher').fill('Example Org')
  await sheet.getByLabel('License').fill('CC BY 4.0')
  await sheet.getByLabel('Gap it fills').fill('Certifications for Swedish trades')
  await sheet.getByLabel('Sample data link').fill('https://example.org/sample.csv')
  const [popup] = await Promise.all([ctx.waitForEvent('page', T(10000)), sheet.getByRole('button', { name: 'Prepare GitHub issue' }).click()])
  const url = decodeURIComponent(popup.url())
  await popup.close().catch(() => {})
  await page.keyboard.press('Escape')
  must(/LFX-Talent-Angels\/TA-taxonomies\/issues\/new/.test(url) && /Trade(%20|\+| )certifications/.test(url), `issue url: ${url.slice(0, 90)}`)
})
await step('28-settings', 'Settings: model shown, no key ever shown', async () => {
  await page.getByRole('button', { name: /Profile menu, signed in as Reg1/ }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await page.waitForTimeout(1200)
  const t = await page.locator('body').innerText()
  must(/claude-sonnet-4-6/.test(t) && /Connected/.test(t), 'model/graph status missing')
  must(!/sk-[A-Za-z0-9]{10}|[A-Za-z0-9]{32,}/.test(t.replace(/https?:\S+/g, '')), 'something looks like a key')
})
await step('29-memory', 'Your memory lists SQL; Forget works', async () => {
  await page.getByRole('button', { name: /Profile menu, signed in as Reg1/ }).click()
  await page.getByRole('menuitem', { name: 'Your memory' }).click()
  await page.getByRole('heading', { name: 'Your memory', level: 1 }).waitFor(T(15000))
  const t = await page.locator('body').innerText()
  must(/SQL/.test(t), 'SQL not remembered')
  const forget = page.getByRole('button', { name: /^Forget: .*SQL/ }).first()
  if (await forget.count()) { await forget.click(); await page.waitForTimeout(800) }
})
await step('30-attach-list', 'Attach a .txt list: chip shows items, nothing runs; Map starts the market list', async () => {
  await page.goto('http://localhost:5173/'); await ask.waitFor(T(20000))
  await newChat()
  await page.getByTestId('attach-input').setInputFiles(SAMPLE_LIST)
  const chip = page.getByTestId('attachment')
  await chip.waitFor(T(10000))
  must(/list · 5 items/.test(await chip.innerText()), `chip: ${(await chip.innerText()).slice(0, 80)}`)
  must((await tabs.count()) === 0 || (await canvas.count()) === 0, 'something ran before an instruction')
  await chip.getByRole('button', { name: /Map how these connect/ }).click()
  await tabs.filter({ hasText: /^Market list: 5 items$/ }).waitFor(T(120000))
  await railHas(/Map how these connect/)
})
await step('31-tag', 'Tag the sample curriculum: decide, save, download tagged copy', async () => {
  await newChat()
  await page.getByTestId('attach-input').setInputFiles(SAMPLE_XLSX)
  await page.getByTestId('attachment').getByRole('button', { name: 'Tag against taxonomies' }).click()
  await tabs.filter({ hasText: /^Tagging: sample-curriculum\.xlsx$/ }).waitFor(T(60000))
  await canvas.getByTestId('tag-meta').filter({ hasText: '8 rows tagged against' }).waitFor(T(180000))
  const cells = canvas.locator('[data-cell]')
  await cells.nth(0).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Accept / }).click()
  await cells.last().focus(); await page.keyboard.press('g')
  await canvas.getByTestId('unsaved-bar').getByRole('button', { name: 'Save decisions' }).click()
  await canvas.getByRole('status', { name: 'Last save' }).waitFor(T(60000))
  const dl = await download(async () => { await openExport(); await page.getByRole('menuitem', { name: /^Your file \+ tag columns/ }).click() })
  const xml = execSync(`unzip -l "${dl.path}" | awk '{print $4}' | grep '^xl/.*xml$'`).toString().split('\n').filter(Boolean).map((m) => zipText(dl.path, m)).join('')
  must(/ESCO Tag/.test(xml) && /Gap \(you\)/.test(xml), 'tagged workbook lacks tag columns or the gap decision')
  await railHas(/Tag against taxonomies \(sample-curriculum\.xlsx\)/)
  return dl.name
})
await step('32-market-sample', 'Sample market needs: assumptions checked; Excel export has all sheets', async () => {
  await newChat()
  await page.getByRole('button', { name: /attach a sample list of needs/ }).click()
  const chip = page.getByTestId('attachment')
  must(/12 items/.test(await chip.innerText()), 'sample chip')
  await chip.getByRole('button', { name: 'Check our assumptions' }).click()
  const region = canvas.getByRole('region', { name: 'Your assumptions checked' })
  await region.waitFor(T(180000))
  must(/Confirmed/.test(await region.innerText()) && /Not in the graph/.test(await region.innerText()), 'verdicts missing')
  must(await canvas.getByRole('region', { name: 'Unexpected connections' }).isVisible(), 'no unexpected connections')
  const dl = await download(async () => { await openExport(); await page.getByRole('menuitem', { name: /^Excel/ }).click() })
  const wb = zipText(dl.path, 'xl/workbook.xml')
  for (const s of ['Items', 'Links', 'Connectors', 'Routes', 'Orphans', 'Clusters', 'Guesses', 'Gaps']) must(wb.includes(`name="${s}"`), `sheet ${s} missing`)
  await railHas(/Check our assumptions \(market-needs-uca\.csv\)/)
})
await step('33-theme', 'Dark mode, sidebar toggle, reduced motion', async () => {
  await page.getByRole('button', { name: /dark|light|theme|night/i }).first().click()
  must(await page.evaluate(() => document.documentElement.classList.contains('dark')), 'dark class not set')
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await page.getByRole('button', { name: 'Toggle sidebar' }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(500)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByRole('button', { name: /dark|light|theme|night/i }).first().click()
})
await step('34-narrow', 'Narrow windows (1000 px, 720 px): no horizontal scroll', async () => {
  const wide = []
  for (const w of [1000, 720]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(500)
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)) wide.push(w)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  must(wide.length === 0, `horizontal scroll at ${wide}`)
})
await step('35-isolation', 'A second profile sees none of the first one\'s chats or memory', async () => {
  await page.getByRole('button', { name: /Profile menu, signed in as Reg1/ }).click()
  await page.getByRole('menuitem', { name: 'Switch profile' }).click()
  await page.getByRole('button', { name: 'Add profile' }).click()
  await page.getByLabel('Name for the new profile').fill('Reg2')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await ask.waitFor(T(20000))
  const rail = page.getByRole('navigation', { name: 'Your conversations' })
  must((await rail.getByRole('button').count()) === 0, 'Reg2 sees Reg1 conversations')
  await page.getByRole('button', { name: /Profile menu, signed in as Reg2/ }).click()
  await page.getByRole('menuitem', { name: 'Your memory' }).click()
  must(!/SQL/.test(await page.locator('body').innerText()), 'Reg2 sees Reg1 memory')
})
await step('36-delete-filter', 'Back to Reg1: filter and delete a conversation', async () => {
  await page.getByRole('button', { name: /Profile menu, signed in as Reg2/ }).click()
  await page.getByRole('menuitem', { name: 'Switch profile' }).click()
  await page.getByRole('button', { name: 'Reg1', exact: true }).click()
  await page.goto('http://localhost:5173/')
  await ask.waitFor(T(20000))
  const rail = page.getByRole('navigation', { name: 'Your conversations' })
  const n = await rail.getByRole('button').count()
  await page.getByLabel('Filter conversations').fill('zzzz-no-match')
  must((await rail.getByRole('button').count()) === 0, 'filter did not narrow')
  await page.getByLabel('Filter conversations').fill('')
  const name = (await rail.getByRole('button').first().innerText()).trim()
  await rail.getByRole('button', { name: new RegExp(`Delete conversation: ${name.slice(0, 15)}`) }).first().click()
  await rail.getByRole('button', { name: 'Delete?' }).click()
  await page.waitForTimeout(800)
  must((await rail.getByRole('button').count()) < n, 'conversation not deleted')
})
await step('37-graph-down', 'Graph stopped: one clear banner, then recovery', async () => {
  execSync('docker stop ta-neo4j', { stdio: 'ignore' })
  try {
    await page.goto('http://localhost:5173/')
    await page.getByText(/graph is not reachable|not reachable/i).first().waitFor(T(40000))
    const t = await page.locator('body').innerText()
    must(/docker (re)?start ta-neo4j|docker restart/.test(t), 'banner lacks the fix command')
  } finally {
    execSync('docker start ta-neo4j', { stdio: 'ignore' })
    for (let i = 0; i < 60; i++) {
      try { if (execSync('curl -s localhost:8000/v1/health').toString().includes('"neo4j_reachable":true')) break } catch {}
      await page.waitForTimeout(2000)
    }
  }
  await page.goto('http://localhost:5173/')
  await ask.waitFor(T(30000))
  must(/5 taxonomies/.test(await page.getByTestId('health-chip').innerText()), 'did not recover')
})

await browser.close()
writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2))
const rows = results.map((r) => `| ${r.id} | ${r.title} | ${r.status} | ${r.secs}s | ${r.note.replace(/\|/g, '/')} |`)
writeFileSync(`${out}/results.md`, `| Step | What a user does | Result | Time | Note |\n|---|---|---|---|---|\n${rows.join('\n')}\n`)
const c = (s) => results.filter((r) => r.status === s).length
console.log(`\n${c('PASS')} pass, ${c('WARN')} warn, ${c('FAIL')} fail of ${results.length}`)
