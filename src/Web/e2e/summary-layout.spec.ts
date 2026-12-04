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
    expect(
      cards.map((card) => card.title).filter((title) => title !== '案件属性'),
    ).toEqual(['指標', '要確認', 'マイルストーン', '課題'])
    const card = (title: string) => cards.find((item) => item.title === title)!
    const [indicators, warnings] = [card('指標'), card('要確認')]
    expect(indicators.top).toBe(warnings.top)
    expect(indicators.right).toBeLessThan(warnings.right)
    for (const card of cards)
      expect(card.bottom).toBeLessThanOrEqual(viewport.height)
    const warningTable = page.getByRole('table', { name: '要確認' })
    await expect(warningTable).toBeVisible()
    const caption = await warningTable
      .locator('caption')
      .evaluate((element) => element.getBoundingClientRect())
    expect(caption.width).toBeLessThanOrEqual(1)
    expect(caption.height).toBeLessThanOrEqual(1)
    const headers = await page
      .locator('main section > header')
      .evaluateAll((elements) =>
        elements.map((element) => ({
          header: element.getBoundingClientRect().height,
          heading: element.querySelector('h2')!.getBoundingClientRect().height,
          button:
            element.querySelector('button')?.getBoundingClientRect().height ??
            null,
        })),
      )
    for (const { header, heading, button } of headers) {
      expect(header).toBeLessThanOrEqual(Math.ceil(heading))
      if (button !== null) expect(button).toBeGreaterThanOrEqual(32)
    }
    for (const card of [indicators, warnings]) {
      expect(card.gap).toBeGreaterThanOrEqual(-1)
      expect(card.gap).toBeLessThan(200)
    }
  })
}
