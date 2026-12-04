import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ta.mockProfiles', '1'))
})

test('profile picker, a memory per profile, forget a fact, and a thread list per profile', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Who.s using Talent Angels/ })).toBeVisible()
  await page.getByRole('button', { name: 'Ana' }).click()

  const menu = page.getByRole('button', { name: /Profile menu, signed in as Ana/ })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Your memory' }).click()
  await expect(page.getByRole('heading', { name: 'Your memory', level: 1 })).toBeVisible()
  await expect(page.getByText('Current job (esco): data analyst')).toBeVisible()
  await expect(page.getByRole('link', { name: 'compare web developer and software developer' })).toBeVisible()
  await page.getByRole('button', { name: 'Forget: Goal: data scientist' }).click()
  await expect(page.getByText('Goal: data scientist')).toHaveCount(0)

  await menu.click()
  await page.getByRole('menuitem', { name: 'Switch profile' }).click()
  await page.getByRole('button', { name: 'Bo' }).click()
  await page.goto('/memory')
  await expect(page.getByText('nurse assistant')).toBeVisible()
  await expect(page.getByText('data analyst')).toHaveCount(0)

  await page.goto('/')
  const threads = page.getByRole('navigation', { name: 'Your conversations' })
  await expect(threads.getByRole('button', { name: /^what is the pay for midwives/ })).toBeVisible()
  await expect(threads.getByRole('button', { name: /compare web developer/ })).toHaveCount(0)
})

test('add a profile, and erase everything needs the typed id', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add profile' }).click()
  await page.getByLabel('Name for the new profile').fill('Cy')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('button', { name: /Profile menu, signed in as Cy/ })).toBeVisible()

  await page.getByRole('button', { name: /Profile menu, signed in as Cy/ }).click()
  await page.getByRole('menuitem', { name: 'Your memory' }).click()
  await page.getByRole('button', { name: 'Erase everything' }).click()
  const confirm = page.getByRole('button', { name: 'Erase everything' }).last()
  await expect(confirm).toBeDisabled()
  await page.getByLabel('Type the profile id to confirm').fill('cy')
  await confirm.click()
  await expect(page.getByRole('heading', { name: /Who.s using Talent Angels/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cy' })).toHaveCount(0)
})

test('without profiles on the server the app opens straight away', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('ta.mockProfiles'))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask about any job or skill')
  // Without profiles the rail still has a menu, it just has no memory or switch entries.
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('menuitem', { name: 'Taxonomies' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Your memory' })).toHaveCount(0)
})
