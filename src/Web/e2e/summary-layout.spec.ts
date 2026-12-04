import { expect, test } from '@playwright/test'

for (const viewport of [
  { width: 1440, height: 749 },
  { width: 1024, height: 768 },
]) {
  test(`summary cards fit without wide gaps at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto('/projects/project-1')
    await expect(page.locator('main dl')).toBeVisible({ timeout: 20000 })
    const cards = await page.evaluate(() =>
      [...document.querySelectorAll('main section')].map((section) => {
        const box = section.getBoundingClientRect()
        const padding = parseFloat(getComputedStyle(section).paddingRight)
        const contentRight = [...section.querySelectorAll('dl > div, table, p')]
          .map((element) => element.getBoundingClientRect().right)
          .reduce((right, value) => Math.max(right, value), box.left)
        return {
          title: section.querySelector('h2')?.textContent,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
          gap: box.right - padding - contentRight,
        }
      }),
    )
    expect(cards.map((card) => card.title)).toEqual([
      '指標',
      '要確認',
      'マイルストーン',
      '課題',
    ])
    const [indicators, warnings] = cards
    expect(indicators.top).toBe(warnings.top)
    expect(indicators.right).toBeLessThan(warnings.right)
    for (const card of cards)
      expect(card.bottom).toBeLessThanOrEqual(viewport.height)
    for (const card of [indicators, warnings]) {
      expect(card.gap).toBeGreaterThanOrEqual(-1)
      expect(card.gap).toBeLessThan(200)
    }
  })
}
