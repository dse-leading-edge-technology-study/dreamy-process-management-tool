import { expect, test, type Page } from '@playwright/test'

const routes = ['/alerts', '/jobs']

test('keeps the keyboard focus outline inside the sortable header', async ({
  page,
}) => {
  await page.goto('/alerts')
  const button = page.locator('main thead th button').first()
  await expect(button).toBeVisible()
  for (
    let i = 0;
    i < 100 && !(await button.evaluate((el) => el === document.activeElement));
    i++
  ) {
    await page.keyboard.press('Tab')
  }
  await expect(button).toBeFocused()
  expect(await button.evaluate((el) => el.matches(':focus-visible'))).toBe(true)
  const outline = await button.evaluate((el) => {
    const style = getComputedStyle(el)
    return {
      style: style.outlineStyle,
      width: parseFloat(style.outlineWidth),
      offset: parseFloat(style.outlineOffset),
    }
  })
  expect(outline.style).not.toBe('none')
  expect(outline.width).toBeGreaterThan(0)
  expect(outline.offset).toBeLessThanOrEqual(-outline.width)
})

for (const coarse of [false, true]) {
  test.describe(`sortable header targets (${coarse ? 'coarse' : 'fine'} pointer)`, () => {
    test.use({ hasTouch: coarse })
    test('covers the header and sorts from its edges', async ({ page }) => {
      await page.goto('/alerts')
      const header = page
        .locator('main thead th')
        .filter({
          has: page.getByRole('button'),
        })
        .first()
      const button = header.getByRole('button')
      await expect(button).toBeVisible()
      const cellBox = await header.boundingBox()
      const buttonBox = await button.boundingBox()
      expect(cellBox).not.toBeNull()
      expect(buttonBox).not.toBeNull()
      expect(buttonBox!.width).toBeGreaterThanOrEqual(coarse ? 44 : 24)
      expect(buttonBox!.height).toBeGreaterThanOrEqual(coarse ? 44 : 24)
      expect(Math.abs(buttonBox!.x - cellBox!.x)).toBeLessThan(1)
      expect(Math.abs(buttonBox!.y - cellBox!.y)).toBeLessThan(1)
      expect(Math.abs(buttonBox!.width - cellBox!.width)).toBeLessThan(1)
      expect(Math.abs(buttonBox!.height - cellBox!.height)).toBeLessThanOrEqual(
        1,
      )
      await button.click({ position: { x: 1, y: 1 } })
      await expect(header).toHaveAttribute('aria-sort', 'ascending')
      await button.click({
        position: { x: buttonBox!.width - 1, y: buttonBox!.height - 1 },
      })
      await expect(header).toHaveAttribute('aria-sort', 'descending')
    })
  })
}

// The stub data is short, so pad the table to the requested number of rows.
async function padRows(page: Page, count: number) {
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  await page.evaluate((target) => {
    const body = document.querySelector('main tbody')!
    const template = body.querySelector('tr')!
    while (body.querySelectorAll('tr').length < target)
      body.appendChild(template.cloneNode(true))
  }, count)
}

test.describe('1440x700 initial view', () => {
  test.use({ viewport: { width: 1440, height: 700 } })
  for (const route of routes) {
    test(`${route} shows ten full rows without scrolling`, async ({ page }) => {
      await page.goto(route)
      await padRows(page, 40)
      const result = await page.evaluate(() => {
        const main = document.querySelector('main')!
        const rows = [...main.querySelectorAll('tbody tr')]
        const view = main.getBoundingClientRect()
        return {
          scrollTop: main.scrollTop,
          tenthBottom: rows[9].getBoundingClientRect().bottom,
          viewBottom: view.bottom,
        }
      })
      expect(result.scrollTop).toBe(0)
      expect(result.tenthBottom).toBeLessThanOrEqual(result.viewBottom)
    })
  }
})

test.describe('long lists scroll in the app main', () => {
  test.use({ viewport: { width: 1280, height: 700 } })
  for (const route of routes) {
    test(`${route} scrolls main, not the table, and the header follows`, async ({
      page,
    }) => {
      await page.goto(route)
      await padRows(page, 60)
      const metrics = await page.evaluate(() => {
        const main = document.querySelector('main')!
        const scroller = main.querySelector<HTMLElement>(
          '[class*="tableScroll"]',
        )!
        return {
          mainOverflows: main.scrollHeight > main.clientHeight + 1,
          tableOverflows: scroller.scrollHeight > scroller.clientHeight + 1,
        }
      })
      expect(metrics.tableOverflows).toBe(false)
      expect(metrics.mainOverflows).toBe(true)
      const header = await page.evaluate(async () => {
        const main = document.querySelector('main')!
        main.scrollTop = 600
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const pinned = main.firstElementChild!.getBoundingClientRect()
        const th = main.querySelector('thead th')!.getBoundingClientRect()
        return {
          scrolled: main.scrollTop,
          pinnedBottom: pinned.bottom,
          headTop: th.top,
        }
      })
      expect(header.scrolled).toBeGreaterThan(0)
      expect(Math.abs(header.headTop - header.pinnedBottom)).toBeLessThan(1.5)
    })
  }
})

test.describe('narrow viewport', () => {
  test.use({ viewport: { width: 480, height: 700 } })
  for (const route of routes) {
    test(`${route} keeps horizontal scroll while the header follows`, async ({
      page,
    }) => {
      await page.goto(route)
      await padRows(page, 60)
      const result = await page.evaluate(async () => {
        const main = document.querySelector('main')!
        const scroller = main.querySelector<HTMLElement>(
          '[class*="tableScroll"]',
        )!
        scroller.scrollLeft = 60
        main.scrollTop = 500
        await new Promise((resolve) => requestAnimationFrame(resolve))
        return {
          canScrollX: scroller.scrollWidth > scroller.clientWidth,
          scrollLeft: scroller.scrollLeft,
          headTop: main.querySelector('thead th')!.getBoundingClientRect().top,
          pinnedBottom: main.firstElementChild!.getBoundingClientRect().bottom,
        }
      })
      expect(result.canScrollX).toBe(true)
      expect(result.scrollLeft).toBeGreaterThan(0)
      expect(Math.abs(result.headTop - result.pinnedBottom)).toBeLessThan(1.5)
    })
  }
})

test.describe('keyword and browser history', () => {
  for (const route of routes) {
    test(`${route} follows the URL on back and drops a pending edit`, async ({
      page,
    }) => {
      await page.goto(route)
      const search = page.getByRole('searchbox').first()
      const q = () => new URL(page.url()).searchParams.get('q')
      await search.fill('aaa')
      await expect.poll(q).toBe('aaa')
      await search.fill('bbb')
      await expect.poll(q).toBe('bbb')
      await search.fill('ccc')
      await page.goBack()
      await expect(search).toHaveValue('aaa')
      await page.waitForTimeout(600)
      expect(q()).toBe('aaa')
      await expect(search).toHaveValue('aaa')
      await page.goForward()
      await expect(search).toHaveValue('bbb')
    })
  }
})
