import { expect, test } from '@playwright/test'
import { answer, headline, lanes, openExample, option, settled, tab } from './helpers'

test('first visit is empty and offers four ways in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Draft room')
  await expect(page.getByRole('button', { name: 'Build a draft' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try a sample' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Explore match files' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open a plan' })).toBeVisible()
  await expect(page.getByText('Saltmarsh')).toHaveCount(0)
  await expect(page.getByText(/isn’t endorsed by Riot Games/)).toBeVisible()
})

test('two actions reach the central finding', async ({ page }) => {
  await openExample(page)
  await expect(headline(page)).toHaveText(/They could switch lanes\.\s*Who should play top\?/)
  await expect(page.locator('.evidence td')).toHaveCount(0)
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/Marlow needs practice playing Renekton against Aurora/)
  await expect(answer(page)).toHaveText('No single pick covers both lineups.')
  expect(await lanes(page)).toEqual({ 'us-top': 'renekton', 'us-mid': 'orianna', 'them-top': 'aurora', 'them-mid': 'gragas' })
})

test('the swap moves their plates along a path and never moves ours', async ({ page }) => {
  await openExample(page)
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/needs practice/)
  const track = await page.evaluate(async () => {
    const read = () =>
      Object.fromEntries([...document.querySelectorAll<HTMLElement>('.field > .plate')].map((p) => {
        const { x, y } = p.getBoundingClientRect()
        return [p.dataset.champion!, [x, y]]
      })) as Record<string, [number, number]>
    const nodes = new Map([...document.querySelectorAll<HTMLElement>('.field > .plate')].map((p) => [p.dataset.champion, p]))
    const frames = [read()]
    const early: string[] = []
    document.querySelector<HTMLButtonElement>('.swap')!.click()
    const until = performance.now() + 700
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame)
      frames.push(read())
      if (!document.querySelector('.field')!.classList.contains('is-still')) early.push(document.querySelector('.headline h1')!.textContent!)
    }
    const same = [...document.querySelectorAll<HTMLElement>('.field > .plate')].every((p) => nodes.get(p.dataset.champion) === p)
    return { frames, early, same }
  })
  const path = (id: string) => track.frames.map((f) => f[id]!)
  for (const mine of ['renekton', 'orianna']) for (const point of path(mine)) expect(point).toEqual(path(mine)[0])
  for (const theirs of ['aurora', 'gragas']) {
    const ys = path(theirs).map((p) => p[1])
    expect(new Set(ys).size).toBeGreaterThan(4)
    expect(Math.abs(ys.at(-1)! - ys[0]!)).toBeGreaterThan(60)
  }
  // The same elements travelled, and the sentence waited for them to arrive.
  expect(track.same).toBe(true)
  expect(new Set(track.early).size).toBe(1)
  expect(track.early[0]).toMatch(/needs practice/)
  await expect(headline(page)).toHaveText(/Marlow has practised Renekton against Gragas/)
  await page.keyboard.press('s')
  await expect(headline(page)).toHaveText(/needs practice/)
})

test('the plates close when practised and stay open when not', async ({ page }) => {
  await openExample(page)
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/needs practice/)
  const gap = async (theirs: string) => {
    await settled(page)
    return page.evaluate((id) => {
      const [a, b] = ['renekton', id].map((c) => document.querySelector(`.field > .plate[data-champion="${c}"]`)!.getBoundingClientRect())
      const notch = document.querySelector('.notch')!.getBoundingClientRect().width
      return Math.abs(b!.left + notch - a!.right)
    }, theirs)
  }
  expect(await gap('aurora')).toBeGreaterThan(80)
  await page.getByRole('button', { name: 'Swap their lanes' }).click()
  await expect(headline(page)).toHaveText(/practised/)
  expect(await gap('gragas')).toBeLessThan(1.5)
})

test('Gragas fourth, the player who can’t play it, and the way back', async ({ page }) => {
  await openExample(page)
  await option(page, 'Renekton').click()
  await page.getByRole('button', { name: 'Try Gragas fourth' }).click()
  await expect(headline(page)).toHaveText(/We took Gragas\.\s*They have three pairs left\./)
  await expect(page.locator('.lines li')).toHaveCount(3)
  for (const row of await page.locator('.lines li').all()) await expect(row).toContainText('Ornn top, Gragas mid')

  await tab(page, 'Players').click()
  await page.locator('.pool', { hasText: 'Idris' }).getByLabel('Gragas').uncheck()
  await expect(headline(page)).toHaveText(/Gragas fourth is no longer possible/)
  // Their Gragas is a separate choice.
  await expect(page.locator('.pool', { hasText: 'Cato' }).getByLabel('Gragas')).toBeChecked()
  await page.getByRole('button', { name: 'Return to Orianna' }).click()
  await expect(page.locator('.order')).toContainText('Gragas and Aurora')
  await tab(page, 'Fourth pick').click()
  await expect(answer(page)).toHaveText('Every fourth pick leaves a gap.')
  await expect(page.locator('.fourths li')).toHaveCount(4)

  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(headline(page)).toHaveText(/We took Gragas/)
  await tab(page, 'Players').click()
  await expect(page.locator('.pool', { hasText: 'Idris' }).getByLabel('Gragas')).toBeChecked()
})

test('trying a matchup is shown as a trial and leaves the notes alone', async ({ page }) => {
  await openExample(page)
  await tab(page, 'To practise').click()
  await expect(page.locator('.drill-choice')).toHaveCount(3)
  await page.locator('.drill-choice', { hasText: 'K’Sante against Aurora' }).click()
  await expect(headline(page)).toHaveText('After practice, you’d be ready for K’Sante against Aurora.')
  await expect(page.getByText('Practice preview', { exact: true })).toBeVisible()
  await expect(page.locator('.after', { hasText: 'If practised' })).toBeVisible()
  await page.getByRole('button', { name: 'Swap their lanes' }).click()
  await expect(headline(page)).toHaveText('Marlow has practised K’Sante against Gragas.')
  await page.getByRole('button', { name: 'Add to practice plan' }).click()
  await page.keyboard.press('Escape')
  await tab(page, 'This pair').click()
  await expect(answer(page)).toHaveText('No single pick covers both lineups.')
  await expect(page.getByRole('button', { name: /K’Sante against Aurora top: Unprepared/ })).toBeVisible()

  await page.getByRole('button', { name: 'Practice sheet' }).click()
  const sheet = page.locator('.sheet')
  await expect(sheet).toContainText('If practised, we’d cover 6 of 6 pairs.')
  await expect(sheet.locator('.sheet-table tr', { hasText: 'K’Sante' })).toContainText('Unprepared')
  await expect(sheet).toContainText('Take Gragas fourth.')
})

test('an unknown matchup asks a question, and settling it changes the answer', async ({ page }) => {
  await openExample(page)
  await option(page, 'K’Sante').click()
  await expect(headline(page)).toHaveText(/needs practice playing K’Sante against Aurora/)
  await page.locator('.matchup').getByRole('radio', { name: 'Unknown' }).check()
  await expect(answer(page)).toHaveText('One matchup needs checking first.')
  await expect(headline(page)).toHaveText('Ask Marlow about K’Sante against Aurora.')
  await page.locator('.matchup').getByRole('radio', { name: 'Practised' }).check()
  await expect(answer(page)).toHaveText('K’Sante covers every lineup they can show.')
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('.order')).toContainText('Open')
})

test('any pair can be tested for availability alone', async ({ page }) => {
  await openExample(page)
  await tab(page, 'All pairs').click()
  await page.getByText('Test a pair you don’t expect').click()
  await page.getByLabel('Their first champion').fill('renek')
  await page.keyboard.press('Enter')
  await page.getByLabel('Their second champion').fill('Teemo')
  await page.keyboard.press('Enter')
  await expect(page.locator('.any-pair')).toContainText('We could still finish with Ornn or K’Sante.')
  await expect(page.locator('.any-pair')).toContainText('isn’t counted in the totals')
  await expect(answer(page)).toContainText('5 of their 6 pairs')
})

test('fast changes always end on the newest state', async ({ page }) => {
  await openExample(page)
  await option(page, 'Renekton').click()
  await page.evaluate(async () => {
    const swap = () => document.querySelector<HTMLButtonElement>('.swap')!.click()
    const pick = (i: number) => document.querySelectorAll<HTMLButtonElement>('.option')[i]!.click()
    for (let i = 0; i < 12; i++) {
      pick(i % 3)
      await new Promise((r) => setTimeout(r, 30))
      swap()
      await new Promise((r) => setTimeout(r, 45))
    }
    pick(1)
  })
  // Ornn is unprepared for Gragas, so the board has to end with Gragas top.
  await expect(headline(page)).toHaveText(/needs practice playing Ornn against Gragas/)
  expect(await lanes(page)).toEqual({ 'us-top': 'ornn', 'us-mid': 'orianna', 'them-top': 'gragas', 'them-mid': 'aurora' })
  await expect(page.locator('.ghosts > *')).toHaveCount(0)

  await tab(page, 'Players').click()
  const box = page.locator('.pool', { hasText: 'Idris' }).getByLabel('Gragas')
  for (let i = 0; i < 7; i++) await box.click({ delay: 0 })
  await tab(page, 'Fourth pick').click()
  await expect(answer(page)).toHaveText('Every fourth pick leaves a gap.')
})

test('the whole example works from the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try a sample' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Explore draft' }).focus()
  await page.keyboard.press('Enter')
  await settled(page)
  await page.keyboard.press('1')
  await expect(headline(page)).toHaveText(/needs practice/)
  await page.keyboard.press('s')
  await expect(headline(page)).toHaveText(/practised/)
  await tab(page, 'This pair').focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, 'All pairs')).toBeFocused()
  await expect(tab(page, 'All pairs')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.order li').last()).toContainText('Open')
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('.order li').last()).toContainText('Renekton')
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'How LastLock works' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('reduced motion places everything at once and announces the result once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openExample(page)
  await page.evaluate(() => {
    const seen: string[] = []
    ;(window as unknown as { seen: string[] }).seen = seen
    new MutationObserver(() => seen.push(document.querySelector('[aria-live]')!.textContent!)).observe(document.querySelector('[aria-live]')!, { childList: true, characterData: true, subtree: true })
  })
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/needs practice/)
  expect(await page.evaluate(() => document.querySelector('.field')!.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length)).toBe(0)
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  expect(seen).toEqual(['Aurora top. Marlow needs practice playing Renekton against Aurora.'])
})

test('back goes through the run-through to the start, and forward again', async ({ page }) => {
  await openExample(page)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Explore draft' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Try a sample' })).toBeVisible()
  await page.goForward()
  await expect(headline(page)).toBeVisible()
})
