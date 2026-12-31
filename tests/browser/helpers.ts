import { expect, type Page } from '@playwright/test'

export async function openExample(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try a sample' }).click()
  await page.getByRole('button', { name: 'Explore draft' }).click()
  await expect(page.locator('.field.is-still')).toBeVisible()
}

export const headline = (page: Page) => page.locator('.headline h1')
export const answer = (page: Page) => page.locator('.notes h2').first()
export const option = (page: Page, name: string) => page.locator('.option', { hasText: name })
export const tab = (page: Page, name: string) => page.getByRole('tab', { name })
export const settled = (page: Page) => expect(page.locator('.field.is-still')).toBeVisible()

/** Which champion's plate is in which lane, read from where the plates actually are on screen. */
export async function lanes(page: Page): Promise<Record<string, string>> {
  await settled(page)
  return page.evaluate(() => {
    const out: Record<string, string> = {}
    for (const plate of document.querySelectorAll<HTMLElement>('.field > .plate')) {
      const box = plate.getBoundingClientRect()
      for (const slot of document.querySelectorAll<HTMLElement>('[data-slot]')) {
        const [side, role] = slot.dataset.slot!.split('-')
        const place = slot.getBoundingClientRect()
        if (plate.classList.contains(`plate-${side}`) && Math.abs(place.top - box.top) < 2) out[`${side}-${role}`] = plate.dataset.champion!
      }
    }
    return out
  })
}

/** Locks our first option for every pair until the end of the round. */
export async function finishRound(page: Page): Promise<void> {
  const onward = page.locator('.onward')
  for (let turn = 0; turn < 12; turn += 1) {
    await settled(page)
    const choice = page.locator('button.option')
    if (await choice.count()) await choice.first().click()
    await expect(onward).toBeVisible()
    await settled(page)
    const last = (await onward.textContent()) === 'See what caught us'
    await onward.click()
    if (last) return
  }
}
