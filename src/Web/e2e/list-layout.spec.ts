import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1280, height: 700 } })

for (const route of ['/alerts', '/jobs']) {
  test(`${route} long lists scroll in the app main, not in the table`, async ({
    page,
  }) => {
    await page.goto(route)
    const rows = page.getByRole('main').locator('tbody tr')
    await expect(rows.first()).toBeVisible()
    // The stub data is short, so pad the table to force an overflowing list.
    await page.evaluate(() => {
      const body = document.querySelector('main tbody')!
      const template = body.querySelector('tr')!
      while (body.querySelectorAll('tr').length < 60)
        body.appendChild(template.cloneNode(true))
    })
    const metrics = await page.evaluate(() => {
      const main = document.querySelector('main')!
      const scroller = main.querySelector<HTMLElement>(
        '[class*="tableScroll"]',
      )!
      return {
        mainOverflows: main.scrollHeight > main.clientHeight + 1,
        tableOverflows: scroller.scrollHeight > scroller.clientHeight + 1,
        tableHeight: scroller.getBoundingClientRect().height,
        mainHeight: main.clientHeight,
      }
    })
    expect(metrics.tableOverflows).toBe(false)
    expect(metrics.tableHeight).toBeGreaterThan(metrics.mainHeight)
    expect(metrics.mainOverflows).toBe(true)
    const scrolled = await page.evaluate(() => {
      const main = document.querySelector('main')!
      main.scrollTop = main.scrollHeight
      return main.scrollTop
    })
    expect(scrolled).toBeGreaterThan(0)
  })
}
