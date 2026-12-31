import { expect, test, type Page } from '@playwright/test'
import { finishRound, headline, lanes, option, settled } from './helpers'

const onward = (page: Page) => page.locator('.onward')

async function begin(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try a sample' }).click()
  await settled(page)
}

test('the coach commits before their lanes are shown', async ({ page }) => {
  await begin(page)
  await expect(headline(page)).toHaveText(/They could switch lanes\.\s*Who should play top\?/)
  await expect(page.locator('.order')).toContainText('Gragas and Aurora')
  // Before the pick, their champions wait below the lanes and nothing on the page says how it will go.
  expect(await lanes(page)).toEqual({ 'us-mid': 'orianna' })
  await expect(page.locator('.notes')).not.toContainText(/needs practice|covers|caught/)
  await expect(page.locator('.evidence td')).toHaveCount(0)
  await expect(onward(page)).toHaveCount(0)

  // The pick lands first. The lanes are shown afterwards, and only then does the board say what happened.
  const said = await page.evaluate(async () => {
    const seen: string[] = []
    ;[...document.querySelectorAll<HTMLButtonElement>('button.option')].find((b) => b.textContent!.includes('Renekton'))!.click()
    // Watches every frame until the board says what happened, however long this machine takes.
    const until = performance.now() + 15_000
    while (performance.now() < until && !seen.at(-1)?.includes('needs practice')) {
      await new Promise(requestAnimationFrame)
      const line = document.querySelector('.headline h1')!.textContent!.trim()
      const landed = ['aurora', 'gragas'].every((id) => {
        const plate = document.querySelector(`.field > .plate[data-champion="${id}"]`)!.getBoundingClientRect()
        return [...document.querySelectorAll('[data-slot^=them]')].some((slot) => Math.abs(slot.getBoundingClientRect().top - plate.top) < 2)
      })
      const state = `${landed ? 'landed' : 'waiting'}: ${line}`
      if (seen.at(-1) !== state) seen.push(state)
    }
    return seen
  })
  expect(said.some((line) => line.startsWith('waiting: Renekton is locked in.'))).toBe(true)
  expect(said.filter((line) => line.startsWith('waiting') && line.includes('needs practice'))).toEqual([])
  expect(said.at(-1)).toContain('landed: Marlow needs practice playing Renekton against Aurora')
  expect(await lanes(page)).toEqual({ 'us-top': 'renekton', 'us-mid': 'orianna', 'them-top': 'aurora', 'them-mid': 'gragas' })
})

test('their reveal never moves our plates', async ({ page }) => {
  await begin(page)
  await option(page, 'Ornn').click()
  await expect(headline(page)).toHaveText(/is locked in/)
  await settled(page)
  const places = await page.evaluate(async () => {
    const read = () => ['ornn', 'orianna'].map((id) => {
      const { x, y } = document.querySelector(`.field > .plate[data-champion="${id}"]`)!.getBoundingClientRect()
      return `${Math.round(x)},${Math.round(y)}`
    }).join(' ')
    const seen = new Set<string>()
    const until = performance.now() + 1600
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame)
      seen.add(read())
    }
    return [...seen]
  })
  expect(places).toHaveLength(1)
  await expect(onward(page)).toBeVisible()
})

test('the end lists what caught us and leads to the practice sheet', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await begin(page)
  const pairs = await page.locator('.run-marks > *').count()
  await finishRound(page)
  await expect(page.locator('.run-summary h2')).toHaveText(/pairs? caught us\./)
  await expect(page.locator('.run-list li')).toHaveCount(pairs)
  // No marks out of ten, percentages or chances of winning anywhere.
  await expect(page.locator('body')).not.toContainText(/%|score|win rate|chance/i)
  const drill = page.locator('.repairs input').first()
  const name = (await page.locator('.repairs label').first().textContent())!.replace(/^Practise /, '').split(',')[0]!
  const was = await drill.isChecked()
  if (was) await drill.uncheck()
  await drill.check()
  await page.getByRole('button', { name: 'Open the practice sheet' }).click()
  await expect(page.locator('.sheet')).toContainText(name)
  await page.getByRole('button', { name: 'Back to the board' }).click()
  await expect(headline(page)).toBeVisible()
})

test('leaving half way keeps the place, and changing the plan ends the round', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await begin(page)
  await option(page, 'Renekton').click()
  await onward(page).click()
  await expect(page.getByText(/^Pair 2 of/)).toBeVisible()
  await page.getByRole('button', { name: 'Explore draft' }).click()
  await page.getByRole('button', { name: 'Resume practice' }).click()
  await expect(page.getByText(/^Pair 2 of/)).toBeVisible()
  await page.getByRole('button', { name: 'Explore draft' }).click()
  await page.getByRole('tab', { name: 'Players' }).click()
  await page.locator('.pool', { hasText: 'Idris' }).getByLabel('Gragas').uncheck()
  await expect(page.getByRole('button', { name: 'Start practice' })).toBeVisible()
})

test('the run-through leaves the plan as it was', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await begin(page)
  const saved = () => page.evaluate(() => JSON.stringify(localStorage))
  const before = await saved()
  await finishRound(page)
  expect(await saved()).toBe(before)
})

test('the run-through works from the keyboard and reads out each result once', async ({ page }) => {
  await begin(page)
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { seen: string[] }).seen = seen
    const live = document.querySelector('[aria-live]')!
    new MutationObserver(() => live.textContent && seen.push(live.textContent)).observe(live, { childList: true, characterData: true, subtree: true })
  })
  await page.keyboard.press('1')
  await expect(headline(page)).toHaveText(/needs practice/)
  await expect(onward(page)).toBeFocused()
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(['Aurora top. Marlow needs practice playing Renekton against Aurora.'])
  await page.keyboard.press('s')
  await expect(headline(page)).toHaveText(/practised/)
  await onward(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/^Pair 2 of/)).toBeVisible()
  await settled(page)
  await page.keyboard.press('2')
  await expect(headline(page)).toHaveText(/is locked in|ready|holds|needs practice|has practised/)
})

test('another fourth pick starts a new round', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await begin(page)
  await finishRound(page)
  await page.getByRole('button', { name: 'Try another fourth pick' }).click()
  await expect(headline(page)).toHaveText(/Who do we take first\?/)
  await option(page, 'Gragas').click()
  await expect(page.locator('.order')).toContainText('Gragas')
  await expect(page.getByText(/^Pair 1 of 3/)).toBeVisible()
})
