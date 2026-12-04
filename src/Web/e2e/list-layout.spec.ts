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

test.describe('long lists scroll in the table', () => {
  test.use({ viewport: { width: 1280, height: 700 } })
  for (const route of routes) {
    test(`${route} keeps the page fixed and the table header visible`, async ({
      page,
    }) => {
      await page.goto(route)
      await padRows(page, 60)
      const metrics = await page.evaluate(() => {
        const main = document.querySelector('main')!
        const scroller = main.querySelector<HTMLElement>(
          '[class*="tableScroll"]',
        )!
        const pagination = main.querySelector<HTMLElement>(
          ':scope > [class*="toolbar"]',
        )!
        return {
          mainOverflows: main.scrollHeight > main.clientHeight + 1,
          tableOverflows: scroller.scrollHeight > scroller.clientHeight + 1,
          paginationBottom: pagination.getBoundingClientRect().bottom,
          mainBottom: main.getBoundingClientRect().bottom,
        }
      })
      expect(metrics.tableOverflows).toBe(true)
      expect(metrics.mainOverflows).toBe(false)
      expect(metrics.mainBottom - metrics.paginationBottom).toBeLessThanOrEqual(
        16,
      )
      const header = await page.evaluate(async () => {
        const main = document.querySelector('main')!
        const scroller = main.querySelector<HTMLElement>(
          '[class*="tableScroll"]',
        )!
        scroller.scrollTop = 600
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const scrollerBox = scroller.getBoundingClientRect()
        const th = scroller.querySelector('thead th')!.getBoundingClientRect()
        return {
          scrolled: scroller.scrollTop,
          scrollerTop: scrollerBox.top,
          headTop: th.top,
        }
      })
      expect(header.scrolled).toBeGreaterThan(0)
      expect(Math.abs(header.headTop - header.scrollerTop)).toBeLessThan(1.5)
    })
  }
})

test.describe('table fills the viewport', () => {
  for (const height of [600, 749, 1100]) {
    for (const route of routes) {
      test(`${route} fills the remaining ${height}px and keeps filters visible`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 1280, height })
        await page.goto(route)
        await padRows(page, 60)
        const search = page.getByRole('searchbox').first()
        await expect(search).toBeVisible()
        const metrics = await page.evaluate(() => {
          const main = document.querySelector('main')!
          const scroller = main.querySelector<HTMLElement>(
            '[class*="tableScroll"]',
          )!
          const pagination = main.querySelector<HTMLElement>(
            ':scope > [class*="toolbar"]',
          )!
          return {
            mainOverflows: main.scrollHeight > main.clientHeight + 1,
            tableOverflows: scroller.scrollHeight > scroller.clientHeight + 1,
            bottomGap:
              main.getBoundingClientRect().bottom -
              pagination.getBoundingClientRect().bottom,
          }
        })
        expect(metrics.mainOverflows).toBe(false)
        expect(metrics.tableOverflows).toBe(true)
        expect(metrics.bottomGap).toBeLessThanOrEqual(8)
        await page
          .locator('main [class*="tableScroll"]')
          .evaluate((element) => {
            element.scrollTop = 500
          })
        await expect(search).toBeVisible()
        await expect(page.locator('main thead th').first()).toBeInViewport()
      })
    }
  }
})

test('sizes semantic columns and keeps the actions column on the right', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/jobs')
  const scroller = page.locator('main [class*="tableScroll"]')
  const actionsHeader = scroller.locator('thead th[data-kind="actions"]')
  const amountCell = scroller.locator('tbody td[data-kind="number"]').first()
  await expect(actionsHeader).toBeVisible()
  await expect(amountCell).toHaveCSS('text-align', 'right')
  const metrics = await scroller.evaluate((element) => {
    const header = element.querySelector<HTMLElement>(
      'thead th[data-kind="actions"]',
    )!
    const cell = element.querySelector<HTMLElement>(
      'tbody td[data-kind="actions"]',
    )!
    const button = cell.querySelector('button')!
    const box = element.getBoundingClientRect()
    return {
      headerPosition: getComputedStyle(header).position,
      headerRight: header.getBoundingClientRect().right,
      scrollerRight: box.right,
      buttonRight: button.getBoundingClientRect().right,
      cellRight: cell.getBoundingClientRect().right,
    }
  })
  expect(metrics.headerPosition).toBe('sticky')
  expect(metrics.scrollerRight - metrics.headerRight).toBeLessThanOrEqual(2)
  expect(metrics.cellRight - metrics.buttonRight).toBeGreaterThanOrEqual(0)
})

test('honors a configured process column width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/projects/project-1/processes')
  await page.getByRole('button', { name: '表示列', exact: true }).click()
  await page.getByRole('menuitem', { name: '列の並び順と幅' }).click()
  const dialog = page.getByRole('dialog', { name: '列の並び順と幅' })
  await dialog.getByLabel('進捗の列幅').fill('400')
  await dialog.getByRole('button', { name: '閉じる' }).last().click()
  const header = page.getByRole('columnheader', { name: '進捗', exact: true })
  await expect(header).toBeVisible()
  expect((await header.boundingBox())!.width).toBeGreaterThanOrEqual(400)
})

for (const { route, column } of [
  { route: '/projects', column: '顧客' },
  { route: '/projects/project-1/processes', column: '状態' },
]) {
  test(`chooses columns on ${route} from a dropdown without moving the table`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 749 })
    await page.goto(route)
    const table = page.locator('main table').first()
    await expect(
      page.getByRole('columnheader', { name: column, exact: true }),
    ).toBeVisible()
    const before = (await table.boundingBox())!.y
    const trigger = page.getByRole('button', { name: '表示列', exact: true })
    await trigger.click()
    const menu = page.getByRole('menu', { name: '表示列' })
    const item = menu.getByRole('menuitemcheckbox', { name: column })
    await item.click()
    await expect(
      page.getByRole('columnheader', { name: column, exact: true }),
    ).toHaveCount(0)
    await expect(item).toHaveAttribute('aria-checked', 'false')
    expect((await table.boundingBox())!.y).toBe(before)
    await menu.getByRole('menuitem', { name: '初期の表示に戻す' }).click()
    await expect(
      page.getByRole('columnheader', { name: column, exact: true }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
}

test('limits long code columns and exposes the full value on hover and focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/jobs')
  const cell = page.locator('main tbody td[data-kind="code"]').first()
  await expect(cell).toBeVisible()
  await expect(cell).not.toHaveAttribute('tabindex', '0')
  const value = 'long-file-name-'.repeat(12) + '.xlsx'
  const dimensions = await cell.evaluate((element, text) => {
    element.textContent = text
    return {
      width: element.getBoundingClientRect().width,
      contentWidth: element.scrollWidth,
      overflow: getComputedStyle(element).overflowX,
    }
  }, value)
  expect(dimensions.width).toBeLessThanOrEqual(200)
  expect(dimensions.contentWidth).toBeGreaterThan(dimensions.width)
  expect(dimensions.overflow).toBe('hidden')
  await expect(cell).toHaveAttribute('tabindex', '0')
  await cell.evaluate((element) => {
    element.style.minWidth = '2500px'
  })
  await expect(cell).not.toHaveAttribute('tabindex', '0')
  await cell.evaluate((element) => {
    element.style.minWidth = ''
  })
  await expect(cell).toHaveAttribute('tabindex', '0')
  await cell.hover()
  await expect(page.getByRole('tooltip')).toHaveText(value)
  await page.mouse.move(0, 0)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await cell.focus()
  await expect(page.getByRole('tooltip')).toHaveText(value)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await cell.evaluate((element) => {
    element.textContent = 'short.xlsx'
  })
  await expect(cell).not.toHaveAttribute('tabindex', '0')
})

test('only clipped code cells without controls add a keyboard stop', async ({
  page,
}) => {
  await page.goto('/alerts')
  const cells = page.locator('main tbody td[data-kind="code"]')
  await expect(cells.first()).toBeVisible()
  const shortCells = await cells.evaluateAll(
    (elements) =>
      elements.filter(
        (element) =>
          element.scrollWidth <= element.clientWidth &&
          element.scrollHeight <= element.clientHeight,
      ).length,
  )
  expect(shortCells).toBeGreaterThan(0)
  await expect
    .poll(() =>
      cells.evaluateAll(
        (elements) =>
          elements.filter(
            (element) =>
              element.scrollWidth <= element.clientWidth &&
              element.scrollHeight <= element.clientHeight &&
              element.tabIndex >= 0,
          ).length,
      ),
    )
    .toBe(0)

  // The alert center no longer has linked code cells, so put a link into a clipped one.
  const cell = cells.first()
  const value = 'long-related-process-'.repeat(20)
  await cell.evaluate((element, text) => {
    element.textContent = text
  }, value)
  await expect
    .poll(() =>
      cell.evaluate((element) => element.scrollWidth > element.clientWidth),
    )
    .toBe(true)
  await expect(cell).toHaveAttribute('tabindex', '0')
  await cell.evaluate((element, text) => {
    const anchor = document.createElement('a')
    anchor.href = '#related-process'
    anchor.textContent = text
    element.replaceChildren(anchor)
  }, value)
  const link = cell.locator('a')
  await expect(cell).not.toHaveAttribute('tabindex', '0')
  await link.focus()
  await expect(page.getByRole('tooltip')).toHaveText(value)

  await page.goto('/projects/project-1/processes')
  const buttonCell = page
    .locator('main tbody td[data-kind="code"]')
    .filter({ has: page.locator('button') })
    .first()
  const button = buttonCell.getByRole('button')
  await button.evaluate((element, text) => {
    element.textContent = text
  }, value)
  await expect
    .poll(() =>
      buttonCell.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      ),
    )
    .toBe(true)
  await expect(buttonCell).not.toHaveAttribute('tabindex', '0')
  await buttonCell.locator('..').getByRole('checkbox').focus()
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText(value)
})

test('confirms before discarding terminology edits from escape or outside click', async ({
  page,
}) => {
  await page.goto('/admin')
  await page.getByRole('button', { name: '呼び方', exact: true }).click()
  const input = page.getByLabel('呼び方（日本語）')
  await input.fill('工事')
  await page.keyboard.press('Escape')
  let confirmation = page.getByRole('dialog', { name: '変更を破棄しますか？' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: '編集を続ける' }).click()
  await expect(input).toHaveValue('工事')
  await page.mouse.click(5, 5)
  confirmation = page.getByRole('dialog', { name: '変更を破棄しますか？' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: '編集を続ける' }).click()
  await expect(input).toHaveValue('工事')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('呼び方を保存しました。')).toBeVisible()
  await page
    .getByRole('dialog', { name: '呼び方' })
    .getByRole('button', { name: '閉じる' })
    .click()
  await expect(page.getByRole('dialog', { name: '呼び方' })).toHaveCount(0)
})

for (const height of [600, 749, 1100]) {
  test(`admin table fills the ${height}px viewport and settings remain available`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height })
    await page.goto('/admin')
    await padRows(page, 60)
    const metrics = await page.evaluate(() => {
      const main = document.querySelector('main')!
      const scroller = main.querySelector<HTMLElement>(
        '[class*="tableScroll"]',
      )!
      return {
        mainOverflows: main.scrollHeight > main.clientHeight + 1,
        tableOverflows: scroller.scrollHeight > scroller.clientHeight + 1,
        bottomGap:
          main.getBoundingClientRect().bottom -
          scroller.getBoundingClientRect().bottom,
      }
    })
    expect(metrics.mainOverflows).toBe(false)
    expect(metrics.tableOverflows).toBe(true)
    expect(metrics.bottomGap).toBeLessThanOrEqual(8)
    await page.getByRole('button', { name: '呼び方', exact: true }).click()
    await expect(page.getByRole('dialog', { name: '呼び方' })).toBeVisible()
    await expect(page.getByLabel('呼び方（日本語）')).toBeVisible()
  })
}

test('keeps the sticky actions column opaque while horizontally scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 700 })
  await page.goto('/jobs')
  const scroller = page.locator('main [class*="tableScroll"]')
  const metrics = await scroller.evaluate((element) => {
    const scrollElement = element as HTMLElement
    scrollElement.scrollLeft = scrollElement.scrollWidth
    const box = scrollElement.getBoundingClientRect()
    const cell = scrollElement.querySelector<HTMLElement>(
      'tbody tr:nth-child(2) td[data-kind="actions"]',
    )!
    return {
      canScroll: scrollElement.scrollWidth > scrollElement.clientWidth,
      cellRight: cell.getBoundingClientRect().right,
      scrollerRight: box.right,
      initialBackground: getComputedStyle(cell).backgroundColor,
    }
  })
  expect(metrics.canScroll).toBe(true)
  expect(metrics.scrollerRight - metrics.cellRight).toBeLessThanOrEqual(2)
  expect(metrics.initialBackground).not.toBe('rgba(0, 0, 0, 0)')
  const actionCell = scroller.locator(
    'tbody tr:nth-child(2) td[data-kind="actions"]',
  )
  await actionCell.hover()
  const backgrounds = await actionCell.evaluate((cell) => ({
    cell: getComputedStyle(cell).backgroundColor,
    row: getComputedStyle(cell.parentElement!).backgroundColor,
  }))
  expect(backgrounds.cell).toBe(backgrounds.row)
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
        scroller.scrollTop = 500
        await new Promise((resolve) => requestAnimationFrame(resolve))
        return {
          canScrollX: scroller.scrollWidth > scroller.clientWidth,
          scrollLeft: scroller.scrollLeft,
          headTop: main.querySelector('thead th')!.getBoundingClientRect().top,
          scrollerTop: scroller.getBoundingClientRect().top,
        }
      })
      expect(result.canScrollX).toBe(true)
      expect(result.scrollLeft).toBeGreaterThan(0)
      expect(Math.abs(result.headTop - result.scrollerTop)).toBeLessThan(1.5)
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
