import { expect, test } from '@playwright/test'

// Needs the real API in profile mode (TA_AUTH_MODE=local, TA_SETTINGS_ENABLED=1):
// TA_LIVE=1 TA_LIVE_PROFILES=1 npx playwright test -c playwright.live.config.ts live-profiles
test.skip(!process.env.TA_LIVE_PROFILES, 'live API in profile mode only')
test.use({ viewport: { width: 1440, height: 900 } })

const shots = process.env.SHOTS_DIR

async function addProfile(page: import('@playwright/test').Page, name: string) {
  await expect(page.getByRole('heading', { name: /Who.s using Talent Angels/ })).toBeVisible()
  await page.getByRole('button', { name: 'Add profile' }).click()
  await page.getByLabel('Name for the new profile').fill(name)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('button', { name: new RegExp(`Profile menu, signed in as ${name}`) })).toBeVisible()
}

async function erase(page: import('@playwright/test').Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`Profile menu, signed in as ${name}`) }).click()
  await page.getByRole('menuitem', { name: 'Your memory' }).click()
  await expect(page.getByRole('heading', { name: 'Your memory', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Erase everything' }).click()
  await page.getByLabel('Type the profile id to confirm').fill(name.toLowerCase())
  await page.getByRole('button', { name: 'Erase everything' }).last().click()
  await expect(page.getByRole('heading', { name: /Who.s using Talent Angels/ })).toBeVisible()
}

test('profiles keep their own conversations and memory; settings show the model, never a key', async ({ page }) => {
  test.setTimeout(180_000)
  const stamp = Date.now().toString(36).slice(-4)
  const ana = `Ana${stamp}`
  const bo = `Bo${stamp}`
  await page.goto('/')
  await addProfile(page, ana)

  // A slash command makes no model call.
  await page.getByRole('combobox', { name: /Ask a question/ }).fill('/map use object-oriented programming')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  const threads = page.getByRole('navigation', { name: 'Your conversations' })
  await expect(threads.getByRole('button', { name: /^Map: use object-oriented/ })).toBeVisible({ timeout: 90_000 })

  await page.getByRole('button', { name: new RegExp(`Profile menu, signed in as ${ana}`) }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await expect(page.getByText('Model', { exact: true }).first()).toBeVisible()
  await expect(page.locator('body')).not.toContainText(/sk-[A-Za-z0-9]{8}/)
  if (shots) await page.screenshot({ path: `${shots}/settings.png` })

  await page.goto('/')
  await page.getByRole('button', { name: new RegExp(`Profile menu, signed in as ${ana}`) }).click()
  await page.getByRole('menuitem', { name: 'Switch profile' }).click()
  await addProfile(page, bo)
  await expect(page.getByRole('navigation', { name: 'Your conversations' }).getByRole('button', { name: /^Map: use object-oriented/ })).toHaveCount(0)
  if (shots) await page.screenshot({ path: `${shots}/profile-bo.png` })

  // Clean up: both profiles live only in the scratch TA home.
  await erase(page, bo)
  await page.getByRole('button', { name: ana }).click()
  await expect(page.getByRole('navigation', { name: 'Your conversations' }).getByRole('button', { name: /^Map: use object-oriented/ })).toBeVisible()
  await erase(page, ana)
})
