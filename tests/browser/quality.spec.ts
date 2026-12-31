import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { finishRound, headline, openExample, option, settled, tab } from './helpers'

const SIZES = [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]] as const

async function noOverflow(page: Page, where: string) {
  const wide = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth
    const inScroller = (el: Element) => el.closest('.evidence-wrap, .grid-scroll, .tabs, .visually-hidden, .field')
    return [...document.querySelectorAll('body *')].filter((el) => {
      const box = el.getBoundingClientRect()
      return box.width > 0 && (box.right > limit + 1 || box.left < -1) && !inScroller(el) && getComputedStyle(el).position !== 'fixed'
    }).map((el) => `${el.tagName}.${el.className}`).slice(0, 5)
  })
  expect(wide, where).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), where).toBe(true)
}

for (const [width, height] of SIZES) {
  test(`nothing spills or clips at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await noOverflow(page, 'start')
    await openExample(page)
    await noOverflow(page, 'board')
    await option(page, 'Renekton').click()
    await expect(headline(page)).toHaveText(/needs practice/)
    await noOverflow(page, 'finding')
    // Every champion name fits inside its plate.
    const fits = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.field > .plate')].every((plate) => {
      const name = plate.querySelector('.plate-name')!.getBoundingClientRect()
      return name.right <= plate.getBoundingClientRect().right
    }))
    expect(fits).toBe(true)
    for (const name of ['All pairs', 'Fourth pick', 'To practise', 'Players']) {
      await tab(page, name).click()
      await noOverflow(page, name)
    }
    await page.getByRole('button', { name: 'Edit plan' }).click()
    await noOverflow(page, 'editor')
    await page.getByRole('button', { name: 'Look through the draft' }).click()
    await page.getByRole('button', { name: 'Practice sheet' }).click()
    await noOverflow(page, 'practice sheet')
  })
}

/** Every plate and every name on it stays inside its place, wherever plates are drawn. */
async function namesFit(page: Page, where: string) {
  const over = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.plate')].flatMap((plate) => {
      const name = plate.querySelector('.plate-name')
      if (!name || Number(getComputedStyle(plate).opacity) < 0.9) return []
      const text = document.createRange()
      text.selectNodeContents(name)
      const inner = text.getBoundingClientRect()
      const outer = plate.getBoundingClientRect()
      return inner.width > 0 && (inner.right > outer.right + 1 || inner.left < outer.left - 1 || inner.bottom > outer.bottom + 6) ? [`${plate.textContent}`] : []
    }))
  expect(over, where).toEqual([])
}

/** Visits every screen that version 2 added and hands each one to a check. */
async function newScreens(page: Page, look: (where: string) => Promise<void>) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Try a sample' }).click()
  await settled(page)
  await look('run-through, before the pick')
  await option(page, 'Renekton').click()
  await expect(page.locator('.onward')).toBeVisible()
  await look('run-through, after the reveal')
  await page.getByRole('button', { name: 'Next pair' }).click()
  await finishRound(page)
  await look('what caught us')
  await page.getByRole('button', { name: 'Try another fourth pick' }).click()
  await look('choosing our fourth')
  await page.getByRole('button', { name: 'Explore draft' }).click()
  await page.getByRole('button', { name: 'Edit plan' }).click()
  for (const name of [/^Mid, Quarry Hill/, /^Top matchups/]) {
    await page.locator('.build-lanes').getByRole('button', { name }).click()
    await look(`building, ${name.source}`)
  }
  for (const name of ['The series', 'Earlier games', 'This game so far', 'Files']) {
    await page.locator('.order button', { hasText: name }).click()
    await look(`building, ${name}`)
  }
  await page.getByRole('button', { name: 'LastLock, start screen' }).click()
  await page.getByRole('button', { name: 'Build a draft' }).click()
  await page.getByRole('button', { name: 'Practise the last pick' }).click()
  await look('an empty board')
  await page.getByRole('button', { name: 'LastLock, start screen' }).click()
  await page.getByRole('button', { name: 'Explore match files' }).click()
  await look('scouting, no files')
  await page.getByRole('button', { name: 'Explore a sample team' }).click()
  await look('scouting, teams')
  await page.getByRole('button', { name: /Quarry Hill/ }).click()
  await page.locator('.scouted summary').first().click()
  await look('scouting, players')
}

// 640 × 360 is a 1280 × 720 window at 200% zoom.
for (const [width, height] of [...SIZES, [640, 360]] as const) {
  test(`nothing spills or clips on the newer screens at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await newScreens(page, async (where) => {
      await noOverflow(page, where)
      await namesFit(page, where)
    })
  })
}

for (const [width, height] of [[1280, 720], [1024, 768], [768, 1024], [360, 800]] as const) {
  test(`nothing leaves the window in any frame of a movement at ${width} × ${height}`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await page.evaluate(() => {
      const found = new Set<string>()
      let frames = 0
      const look = () => {
        frames += 1
        const limit = document.documentElement.clientWidth
        if (document.documentElement.scrollWidth > limit) found.add(`page is ${document.documentElement.scrollWidth} wide`)
        for (const el of document.querySelectorAll('.plate')) {
          // A plate that is fading in or out may slide past the edge. One that can be read may not.
          if (Number(getComputedStyle(el).opacity) < 0.9) continue
          const box = el.getBoundingClientRect()
          if (box.right > limit + 1 || box.left < -1) found.add(`${el.textContent} reaches ${Math.round(box.right)}`)
        }
        requestAnimationFrame(look)
      }
      Object.assign(window, { spill: () => ({ found: [...found], frames }) })
      look()
    })
    await page.waitForTimeout(1600)
    // Through one pair of the run-through, where plates come from the notes and from below the lanes.
    await page.getByRole('button', { name: 'Try a sample' }).click()
    await settled(page)
    await option(page, 'Renekton').click()
    await expect(page.locator('.app[data-screen=run] .onward')).toBeVisible()
    await settled(page)
    await page.getByRole('button', { name: 'Next pair' }).click()
    await settled(page)
    await page.getByRole('button', { name: 'Explore draft' }).click()
    await settled(page)
    await option(page, 'Renekton').click()
    await expect(headline(page)).toHaveText(/needs practice/)
    await page.getByRole('button', { name: 'Swap their lanes' }).click()
    await settled(page)
    await page.getByRole('button', { name: 'Try Gragas fourth' }).click()
    await settled(page)
    const seen = await page.evaluate(() => (window as unknown as { spill: () => { found: string[]; frames: number } }).spill())
    expect(seen.found).toEqual([])
    expect(seen.frames).toBeGreaterThan(30)
  })
}

test('names stay inside their plates before the display font has loaded', async ({ page }) => {
  await page.route(/league-gothic/, (route) => route.abort())
  for (const [width, height] of [[1024, 768], [360, 800]] as const) {
    await page.setViewportSize({ width, height })
    await openExample(page)
    const spills = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.field > .plate')].filter((plate) => {
      const text = document.createRange()
      text.selectNodeContents(plate.querySelector('.plate-name')!)
      return text.getBoundingClientRect().right > plate.getBoundingClientRect().right
    }).map((plate) => plate.textContent))
    expect(spills).toEqual([])
    await noOverflow(page, `${width} without the font`)
  }
})

test('at 1280 × 720 the choice, the open joint and the reason are visible together', async ({ page }) => {
  await openExample(page)
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/needs practice/)
  for (const target of [headline(page), page.locator('.lane').first(), page.locator('.swap'), page.locator('.answer'), page.locator('.evidence'), page.getByRole('button', { name: 'Try Gragas fourth' })]) {
    await expect(target).toBeInViewport({ ratio: 1 })
  }
})

test('the lanes stay where they are through every state of the board', async ({ page }) => {
  await openExample(page)
  const top = () => page.locator('.lane').first().evaluate((el) => Math.round(el.getBoundingClientRect().top))
  const start = await top()
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/needs practice/)
  expect(await top()).toBe(start)
  await page.getByRole('button', { name: 'What if Marlow practised this?' }).click()
  await expect(headline(page)).toHaveText(/After practice, you’d be ready/)
  expect(await top()).toBe(start)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Try Gragas fourth' }).click()
  await expect(headline(page)).toHaveText(/We took Gragas/)
  expect(await top()).toBe(start)
})

test('200% zoom keeps every control reachable', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 })
  await openExample(page)
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/needs practice/)
  await noOverflow(page, '200%')
  const swap = page.getByRole('button', { name: 'Swap their lanes' })
  await swap.scrollIntoViewIfNeeded()
  await expect(swap).toBeInViewport()
})

test('touch targets are at least 40 pixels tall on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const tall = async (where: string) => expect(await smallTargets(page), where).toEqual([])
  await openExample(page)
  await option(page, 'Renekton').click()
  await settled(page)
  await tall('board')
  await newScreens(page, tall)
})

const smallTargets = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, summary, .choice label, label.tick')].filter((el) => {
      const box = el.getBoundingClientRect()
      return box.width > 0 && box.height < 40
    }).map((el) => `${el.textContent} ${el.getBoundingClientRect().height}`),
  )

test('automated accessibility checks pass on every screen', async ({ page }) => {
  // A full audit of every screen in one test needs more than the usual limit on a busy machine.
  test.slow()
  const check = async (where: string) => {
    await page.waitForTimeout(450)
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze()
    expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
  }
  await page.goto('/')
  await check('start')
  await openExample(page)
  await check('board')
  await option(page, 'Renekton').click()
  await expect(headline(page)).toHaveText(/needs practice/)
  await check('finding')
  for (const name of ['All pairs', 'Fourth pick', 'To practise', 'Players']) {
    await tab(page, name).click()
    await check(name)
  }
  await page.getByRole('button', { name: 'Edit plan' }).click()
  await check('editor')
  await page.getByRole('button', { name: 'How it works' }).click()
  await check('guide')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Look through the draft' }).click()
  await page.getByRole('button', { name: 'Practice sheet' }).click()
  await check('practice sheet')
})

test('automated accessibility checks pass on the newer screens', async ({ page }) => {
  test.slow()
  await newScreens(page, async (where) => {
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze()
    expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
  })
})

test('nothing leaves the page and nothing is logged', async ({ page, baseURL }) => {
  const outside: string[] = []
  const logged: string[] = []
  page.on('request', (r) => !r.url().startsWith(baseURL!) && outside.push(r.url()))
  page.on('console', (m) => logged.push(m.text()))
  page.on('pageerror', (e) => logged.push(e.message))
  await openExample(page)
  await option(page, 'Ornn').click()
  await tab(page, 'Fourth pick').click()
  await page.getByRole('button', { name: 'Practice sheet' }).click()
  expect(outside).toEqual([])
  expect(logged).toEqual([])
  const blocked = await page.evaluate(() => fetch('https://example.com').then(() => false, () => true))
  expect(blocked).toBe(true)
})

test('the printed sheet explains the decision without the app around it', async ({ page }) => {
  await openExample(page)
  await page.getByRole('button', { name: 'Practice sheet' }).click()
  await page.getByLabel('Coach’s note').fill('Marlow and Tansy first block.')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.bar')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Print this sheet' })).toBeHidden()
  await expect(page.locator('.sheet-note .print-only')).toHaveText('Marlow and Tansy first block.')
  await expect(page.locator('.sheet-finding')).toContainText('Gragas and Aurora can swap lanes. No single pick covers both lineups.')
})
