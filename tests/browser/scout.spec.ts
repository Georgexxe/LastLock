import { expect, test, type Page } from '@playwright/test'
import { headline, openExample, option } from './helpers'

/** Two invented games in the shape of the licensed files. The words don't come from any real match. */
const GAMES = [
  'title,series_id,game_id,game_number,map,patch,started_at,finished,winner_team_id,team1_id,team1_name,team1_side,team1_score,team2_id,team2_name,team2_side,team2_score,session,session_valid',
  'lol,S1,G1,1,rift,26.1,2026-01-10T10:00:00Z,true,T1,T1,Alpha,blue,1,T2,Beta,red,0,1,true',
  'lol,S2,G2,1,rift,26.1,2026-01-17T10:00:00Z,true,T1,T1,Alpha,blue,1,T2,Beta,red,0,1,true',
].join('\n')
const row = (game: number, champions: string[]) =>
  champions.map((c, i) => `lol,S${game},G${game},1,${i < 5 ? 'T1,Alpha,blue' : 'T2,Beta,red'},P${i},Handle${i},${c.replace(/ /g, '')},${c},played,1`)
const ROSTERS = [
  'title,series_id,game_id,game_number,team_id,team_name,side,player_id,player_name,character_id,character_name,participation_status,session',
  ...row(1, ['Shen', 'Vi', 'Vex', 'Jinx', 'Lulu', 'Sett', 'Sejuani', 'Yone', 'Ashe', 'Nami']),
  ...row(2, ['Shen', 'Vi', 'Vex', 'Jinx', 'Lulu', 'Yone', 'Sejuani', 'Zed', 'Ashe', 'Nami']),
].join('\n')
const csv = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })

async function openFiles(page: Page, files: ReturnType<typeof csv>[]) {
  const chooser = page.waitForEvent('filechooser')
  await page.locator('input[type=file]').click()
  await (await chooser).setFiles(files)
}
const player = (page: Page, name: string) => page.getByRole('group', { name, exact: true })

test('made-up match files lead to a plan, and straight into a run-through', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore match files' }).click()
  await page.getByRole('button', { name: 'Explore a sample team' }).click()
  await page.getByRole('button', { name: /Quarry Hill/ }).click()
  await expect(headline(page)).toHaveText(/Two champions could go to more than one player\./)
  await expect(page.locator('.shared li')).toHaveCount(2)
  await expect(page.locator('.shared li').first()).toContainText('Cato')
  await expect(page.locator('.shared li').first()).toContainText('Soren')

  // Nothing is assumed. Without roles and ticks there is nothing to put on the board.
  await expect(page.locator('.scouted input:checked')).toHaveCount(0)
  const put = page.getByRole('button', { name: 'Put them on the board' })
  await expect(put).toBeDisabled()
  await player(page, 'Cato').getByRole('checkbox', { name: 'Gragas' }).check()
  await expect(page.getByText('Choose a role for Cato.')).toBeVisible()
  await player(page, 'Cato').getByRole('radio', { name: 'Top' }).check()
  await player(page, 'Soren').getByRole('radio', { name: 'Top' }).check()
  await expect(page.getByText('Two players are down as top.')).toBeVisible()
  await player(page, 'Soren').getByRole('radio', { name: 'Mid' }).check()
  await player(page, 'Cato').getByRole('checkbox', { name: 'Aurora' }).check()
  for (const name of ['Gragas', 'Aurora']) await player(page, 'Soren').getByRole('checkbox', { name }).check()

  // The games behind a count are one press away.
  await player(page, 'Cato').locator('summary').first().click()
  await expect(player(page, 'Cato').locator('details[open] li')).toHaveCount(4)
  await expect(player(page, 'Cato').locator('details[open] li').first()).toHaveText(/2026, game \d against /)
  await put.click()

  await expect(page.locator('.title-input')).toHaveValue(/Quarry Hill/)
  await expect(page.locator('.build-lanes')).toContainText('Cato')
  const type = async (...names: string[]) => {
    for (const name of names) {
      await page.locator('.notes').getByRole('combobox').first().fill(name)
      await page.locator('.notes').getByRole('combobox').first().press('Enter')
    }
  }
  await type('Ornn')
  await page.getByRole('button', { name: /^Next: / }).click()
  await type('Orianna')
  // The lane their players share is offered before the first run-through.
  await page.getByRole('button', { name: 'Start rehearsing' }).click()
  await expect(headline(page)).toHaveText(/How ready are we in top lane\?/)
  await expect(page.getByLabel('Check top when we rehearse')).toBeChecked()
  await page.getByRole('button', { name: 'Start rehearsing' }).click()
  await option(page, 'Orianna').click()
  await expect(page.locator('.order')).toContainText('Gragas and Aurora')
  await option(page, 'Ornn').click()
  await expect(headline(page)).toHaveText(/Ornn/)
  await expect(page.locator('.field-area')).toContainText('Cato')
})

test('licensed match files stay on the page and can’t be saved or exported', async ({ page }) => {
  const requests: string[] = []
  await openExample(page)
  await page.getByRole('button', { name: 'LastLock, start screen' }).click()
  page.on('request', (r) => requests.push(r.url()))
  await page.getByRole('button', { name: 'Explore match files' }).click()
  await openFiles(page, [csv('games.csv', GAMES), csv('rosters.csv', ROSTERS)])
  await page.getByRole('button', { name: /Beta/ }).click()
  await expect(headline(page)).toHaveText(/One champion could go to more than one player\./)
  await expect(page.locator('.shared li')).toContainText('Yone')
  await player(page, 'Handle5').getByRole('radio', { name: 'Top' }).check()
  await player(page, 'Handle7').getByRole('radio', { name: 'Mid' }).check()
  await player(page, 'Handle5').getByRole('checkbox', { name: 'Yone' }).check()
  await player(page, 'Handle7').getByRole('checkbox', { name: 'Yone' }).check()
  await page.getByRole('button', { name: 'Put them on the board' }).click()
  await page.locator('.order button', { hasText: 'Files' }).click()
  await expect(page.getByText('can’t be saved, printed or exported')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save the whole plan' })).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Handle5')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('main')).toBeHidden()
  await page.emulateMedia({ media: 'screen' })
  await expect(page.locator('main')).toBeVisible()
  expect(requests.filter((url) => !url.startsWith('blob:'))).toEqual([])
  await page.reload()
  await expect(page.getByText('Beta')).toHaveCount(0)
})

test('long player and champion names stay inside a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const long = ROSTERS.replace(/Handle5/g, 'AVeryLongPlayerHandleIndeed').replace(/Yone,Yone/g, 'NunuWillump,Nunu & Willump')
  const past = () => page.evaluate(() => [...document.querySelectorAll('.app *')].filter((el) => {
    const box = el.getBoundingClientRect()
    return box.width > 0 && box.right > document.documentElement.clientWidth + 1 && !el.closest('.grid-scroll, .visually-hidden')
  }).map((el) => `${el.className}: ${el.textContent}`))
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore match files' }).click()
  await openFiles(page, [csv('games.csv', GAMES), csv('rosters.csv', long)])
  await page.getByRole('button', { name: /Beta/ }).click()
  await expect(page.locator('.shared li')).toContainText('Nunu & Willump')
  expect(await past()).toEqual([])
  await player(page, 'AVeryLongPlayerHandleIndeed').getByRole('radio', { name: 'Top' }).check()
  await player(page, 'AVeryLongPlayerHandleIndeed').getByRole('checkbox', { name: 'Nunu & Willump' }).check()
  await page.getByRole('button', { name: 'Put them on the board' }).click()
  await expect(page.locator('.build-lanes')).toContainText('AVeryLongPlayerHandleIndeed')
  expect(await past()).toEqual([])
  await page.getByRole('button', { name: 'LastLock, start screen' }).click()
})

test('match files can be added to the plan that is open, and a wrong file changes nothing', async ({ page }) => {
  await openExample(page)
  await page.getByRole('button', { name: 'Edit plan' }).click()
  await page.locator('.order button', { hasText: 'Files' }).click()
  await page.getByRole('button', { name: 'Add players or matchups from a file' }).click()
  await openFiles(page, [csv('games.csv', GAMES), csv('rosters.csv', ROSTERS)])
  await page.getByRole('button', { name: /Beta/ }).click()
  await player(page, 'Handle5').getByRole('radio', { name: 'Top' }).check()
  await player(page, 'Handle5').getByRole('checkbox', { name: 'Sett' }).check()
  await page.getByRole('button', { name: 'Add them to your plan' }).click()
  await page.locator('.build-lanes').getByRole('button', { name: /^Top, .*Edit Handle5/ }).click()
  await expect(page.locator('[data-field="pool.them.top"]')).toContainText('Sett')

  await page.goto('/')
  await page.getByRole('button', { name: 'Explore match files' }).click()
  await openFiles(page, [csv('games.csv', 'a,b\n1,2')])
  await expect(page.getByText('These files can’t be used yet.')).toBeVisible()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Choose again' }).click()
  await expect(page.getByRole('button', { name: 'Explore a sample team' })).toBeVisible()
})
