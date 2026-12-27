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
      // The right edge of the header is the column resize handle.
      const handleBox = await header.getByRole('separator').boundingBox()
      await button.click({
        position: {
          x: handleBox!.x - buttonBox!.x - 1,
          y: buttonBox!.height - 1,
        },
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
    // Items stay aria-disabled while preferences save, and Playwright clicks
    // them anyway; wait until they can be used.
    await expect(item).not.toHaveAttribute('aria-disabled', 'true')
    await item.click()
    await expect(
      page.getByRole('columnheader', { name: column, exact: true }),
    ).toHaveCount(0)
    await expect(item).toHaveAttribute('aria-checked', 'false')
    expect((await table.boundingBox())!.y).toBe(before)
    const reset = menu.getByRole('menuitem', { name: '初期の表示に戻す' })
    await expect(reset).not.toHaveAttribute('aria-disabled', 'true')
    await reset.click()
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

test('reveals clipped plain and focusable name cells on hover and focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects')
  const table = page.locator('main table')
  await expect(table.locator('tbody tr').first()).toBeVisible()
  const customerIndex = await table
    .getByRole('columnheader', { name: '顧客', exact: true })
    .evaluate((header) => (header as HTMLTableCellElement).cellIndex)
  const customer = table
    .locator('tbody tr')
    .first()
    .locator('td')
    .nth(customerIndex)
  const longCustomer = '顧客名が長い場合の確認'.repeat(12)
  await customer.evaluate((cell, text) => {
    cell.textContent = text
  }, longCustomer)
  await expect(customer).toHaveAttribute('tabindex', '0')
  await customer.hover()
  await expect(page.getByRole('tooltip')).toHaveText(longCustomer)
  await page.mouse.move(0, 0)
  await customer.focus()
  await expect(page.getByRole('tooltip')).toHaveText(longCustomer)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)

  const name = table.locator('tbody td[data-kind="name"] a').first()
  const longName = '長い案件名'.repeat(20)
  await name.evaluate((element, text) => {
    element.textContent = text
  }, longName)
  await name.focus()
  await expect(page.getByRole('tooltip')).toHaveText(longName)
  await expect(name.locator('..')).not.toHaveAttribute('tabindex', '0')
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
      const start = new Date()
      await page.clock.install({ time: start })
      await page.goto(route)
      const search = page.getByRole('searchbox').first()
      const q = () => new URL(page.url()).searchParams.get('q')
      await search.fill('aaa')
      await expect.poll(q).toBe('aaa')
      await search.fill('bbb')
      await expect.poll(q).toBe('bbb')
      // Keep this edit pending even when rendering or tracing takes
      // longer than the 300 ms debounce interval on a busy machine.
      await page.clock.pauseAt(new Date(start.getTime() + 60_000))
      await search.fill('ccc')
      await expect(search).toHaveValue('ccc')
      expect(q()).toBe('bbb')
      await page.goBack()
      await page.clock.fastForward(600)
      await page.clock.resume()
      expect(q()).toBe('aaa')
      await expect(search).toHaveValue('aaa')
      await page.goForward()
      await expect(search).toHaveValue('bbb')
    })

    test(`${route} restores the previous search immediately after the next URL is pushed`, async ({
      page,
    }) => {
      await page.goto(route + '?q=bbb')
      const search = page.getByRole('searchbox').first()
      await expect(search).toHaveValue('bbb')
      await search.fill('ccc')
      await page.waitForURL(route + '?q=ccc')
      await page.goBack()
      await expect(page).toHaveURL(route + '?q=bbb')
      await expect(search).toHaveValue('bbb')
      await page.goForward()
      await expect(search).toHaveValue('ccc')
    })
  }
})

test.describe('capacity at 1440x749', () => {
  test.use({ viewport: { width: 1440, height: 749 } })
  test('keeps the page fixed with the legend beside the conditions', async ({
    page,
  }) => {
    await page.goto('/capacity?projectId=project-1')
    const timeline = page.getByRole('region', { name: '負荷' })
    await expect(timeline.getByText('作業班 1', { exact: true })).toBeVisible()
    const metrics = await timeline.evaluate((region) => {
      const main = region.closest('main')!
      const axis = region.querySelector('[class*="_axis_"]')!
      const row = region.querySelector('[class*="_row_"]')!
      const legend = main.querySelector('ul[aria-label="負荷の凡例"]')!
      const resource = main.querySelector('select, [class*="field"] button')!
      const box = (element: Element) => element.getBoundingClientRect()
      return {
        mainOverflows: main.scrollHeight > main.clientHeight + 1,
        regionTop: box(region).top,
        mainTop: box(main).top,
        rows: (box(region).bottom - box(axis).bottom) / box(row).height,
        legend: { top: box(legend).top, bottom: box(legend).bottom },
        resource: { top: box(resource).top, bottom: box(resource).bottom },
        legendRight: box(legend).right,
        mainRight: box(main).right,
      }
    })
    expect(metrics.mainOverflows).toBe(false)
    expect(metrics.regionTop).toBeGreaterThan(metrics.mainTop)
    expect(metrics.rows).toBeGreaterThanOrEqual(10)
    expect(metrics.legend.top).toBeLessThan(metrics.resource.bottom)
    expect(metrics.legend.bottom).toBeGreaterThan(metrics.resource.top)
    expect(metrics.mainRight - metrics.legendRight).toBeLessThanOrEqual(16)
    const axis = await timeline.evaluate(async (element) => {
      element.scrollTop = 200
      element.scrollLeft = 600
      await new Promise((resolve) => requestAnimationFrame(resolve))
      return {
        axisTop: element
          .querySelector('[class*="_axis_"]')!
          .getBoundingClientRect().top,
        regionTop: element.getBoundingClientRect().top,
      }
    })
    expect(Math.abs(axis.axisTop - axis.regionTop)).toBeLessThanOrEqual(1.5)
  })
})

test.describe('wbs at 1440x749', () => {
  test.use({ viewport: { width: 1440, height: 749 } })
  test('keeps task rows ahead of the Gantt and wrapped issues', async ({
    page,
  }) => {
    await page.goto('/projects/project-1/wbs')
    await expect(page.locator('main tbody tr').first()).toBeVisible()
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('process-workspace-v1')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const store = open.result
              .transaction('entities', 'readwrite')
              .objectStore('entities')
            const all = store.getAll()
            all.onsuccess = () => {
              const task = (
                all.result as {
                  resource: string
                  entity: { projectId: string; issueRecords?: unknown[] }
                }[]
              ).find(
                (item) =>
                  item.resource === 'wbs' &&
                  item.entity.projectId === 'project-1',
              )!
              task.entity.issueRecords = Array.from({ length: 6 }, (_, i) => ({
                id: `layout-issue-${i}`,
                title: `課題 ${i} ${'折り返して表示する長い課題の説明です。'.repeat(4)}`,
                status: 'open',
                responsibleId: null,
              }))
              store.put(task).onsuccess = () => resolve()
            }
          }
        }),
    )
    await page.reload()
    await page.locator('main tbody tr').first().getByRole('checkbox').check()
    await expect(page.getByText('課題 0', { exact: false })).toBeVisible()
    const metrics = await page.evaluate(() => {
      const main = document.querySelector('main')!
      const [tasks, issues] = [
        ...main.querySelectorAll<HTMLElement>('[class*="tableScroll"]'),
      ]
      const gantt = main.querySelector('[role="region"]')!
      const box = (element: Element) => element.getBoundingClientRect()
      const rowHeight = box(tasks.querySelector('tbody tr')!).height
      const cell = issues.querySelector('tbody td')!
      return {
        mainOverflows: main.scrollHeight > main.clientHeight + 1,
        taskRows:
          (box(tasks).bottom - box(tasks.querySelector('thead')!).bottom) /
          rowHeight,
        tasksHeight: box(tasks).height,
        ganttHeight: box(gantt).height,
        issuesCardHeight: box(issues.closest('section, [class*="card"]')!)
          .height,
        issueWraps: getComputedStyle(cell).whiteSpace !== 'nowrap',
        issuesScrollX: issues.scrollWidth > issues.clientWidth + 1,
      }
    })
    expect(metrics.mainOverflows).toBe(false)
    expect(metrics.taskRows).toBeGreaterThanOrEqual(5)
    expect(metrics.tasksHeight).toBeGreaterThan(metrics.ganttHeight)
    expect(metrics.tasksHeight).toBeGreaterThan(metrics.issuesCardHeight)
    expect(metrics.issueWraps).toBe(true)
    expect(metrics.issuesScrollX).toBe(false)
  })
})

const filterRoutes = [
  '/alerts',
  '/jobs',
  '/projects',
  '/approvals',
  '/admin',
  '/admin/integrations',
  '/projects/project-1/processes',
  '/projects/project-1/wbs',
  '/capacity',
]
for (const [width, height, maxRows] of [
  [1440, 749, 1],
  [1024, 768, 2],
] as const) {
  test.describe(`list header at ${width}x${height}`, () => {
    test.use({ viewport: { width, height } })
    for (const route of filterRoutes) {
      test(`${route} keeps conditions and actions in ${maxRows} row(s)`, async ({
        page,
      }) => {
        await page.goto(route)
        const bar = page.locator('main [class*="filterBar"]').first()
        await expect(bar).toBeVisible()
        await page.waitForLoadState('networkidle')
        const metrics = await page.evaluate(() => {
          const main = document.querySelector('main')!
          const boxes = [
            ...main.querySelectorAll('[class*="filterBar"] > *'),
            ...main.querySelectorAll('[class*="listActions"]'),
          ]
            .map((element) => element.getBoundingClientRect())
            .filter((box) => box.width > 0 && box.height > 0)
            .sort((a, b) => a.top - b.top)
          let rows = 0
          let bottom = -Infinity
          for (const box of boxes) {
            if (box.top >= bottom - 1) rows += 1
            bottom = Math.max(bottom, box.bottom)
          }
          return {
            rows,
            mainOverflows: main.scrollHeight > main.clientHeight + 1,
          }
        })
        expect(metrics.rows).toBeLessThanOrEqual(maxRows)
        expect(metrics.mainOverflows).toBe(false)
      })
    }
  })
}

test.describe('tablet 1024x768', () => {
  test.use({ viewport: { width: 1024, height: 768 } })

  test('the menu is an icon rail that opens over the content', async ({
    page,
  }) => {
    await page.goto('/alerts')
    const sidebar = page.getByRole('complementary', { name: 'ナビゲーション' })
    const main = page.locator('main')
    await expect(main.locator('tbody tr').first()).toBeVisible()
    expect((await sidebar.boundingBox())!.width).toBeLessThanOrEqual(64)
    const mainWidth = (await main.boundingBox())!.width
    const menu = page.getByRole('button', { name: 'メニュー' })
    await menu.click()
    await expect(menu).toHaveAttribute('aria-expanded', 'true')
    await expect(sidebar.getByText('警告センター')).toBeVisible()
    expect((await sidebar.boundingBox())!.width).toBeGreaterThan(64)
    expect((await main.boundingBox())!.width).toBe(mainWidth)
    await sidebar.getByRole('link').first().focus()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await expect(menu).toBeFocused()
    await expect(sidebar.getByText('警告センター')).toBeHidden()
    await menu.click()
    await sidebar.getByRole('link').last().focus()
    await page.keyboard.press('Tab')
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
  })

  test('process list shows ten rows and the default columns without horizontal scroll', async ({
    page,
  }) => {
    await page.goto('/projects/project-1/processes')
    await padRows(page, 40)
    const metrics = await page.evaluate(() => {
      const main = document.querySelector('main')!
      const table = main.querySelector('table')!
      const scroller = table.closest<HTMLElement>('[class*="tableScroll"]')!
      const view = scroller.getBoundingClientRect()
      const header = document.querySelector<HTMLElement>(
        '[class*="compactProjectNav"]',
      )!
      return {
        mainOverflows: main.scrollHeight > main.clientHeight + 1,
        visibleRows: [...table.querySelectorAll('tbody tr')].filter((row) => {
          const box = row.getBoundingClientRect()
          return box.top >= view.top && box.bottom <= view.bottom
        }).length,
        scrollsX: scroller.scrollWidth > scroller.clientWidth + 1,
        headers: [...table.querySelectorAll('thead th')].map((th) =>
          th.textContent?.trim(),
        ),
        headerClipped: header.scrollWidth > header.clientWidth + 1,
        headerHeight: header.getBoundingClientRect().height,
      }
    })
    expect(metrics.mainOverflows).toBe(false)
    expect(metrics.visibleRows).toBeGreaterThanOrEqual(10)
    expect(metrics.scrollsX).toBe(false)
    expect(metrics.headers).toEqual(
      expect.arrayContaining(['工程番号', '工程名', '状態', '予定完了日']),
    )
    expect(metrics.headers).not.toContain('進捗')
    expect(metrics.headerClipped).toBe(false)
    expect(metrics.headerHeight).toBeLessThanOrEqual(56)
  })

  for (const route of ['/alerts', '/jobs', '/projects']) {
    test(`${route} shows ten rows with the conditions in at most two rows`, async ({
      page,
    }) => {
      await page.goto(route)
      await padRows(page, 40)
      const metrics = await page.evaluate(() => {
        const main = document.querySelector('main')!
        const scroller = main.querySelector<HTMLElement>(
          '[class*="tableScroll"]',
        )!
        const view = scroller.getBoundingClientRect()
        const fields = [
          ...main.querySelectorAll('[class*="filterBar"] > *'),
        ].map((field) => Math.round(field.getBoundingClientRect().top))
        return {
          mainOverflows: main.scrollHeight > main.clientHeight + 1,
          visibleRows: [...scroller.querySelectorAll('tbody tr')].filter(
            (row) => {
              const box = row.getBoundingClientRect()
              return box.top >= view.top && box.bottom <= view.bottom
            },
          ).length,
          filterRows: new Set(fields).size,
        }
      })
      expect(metrics.mainOverflows).toBe(false)
      expect(metrics.visibleRows).toBeGreaterThanOrEqual(10)
      expect(metrics.filterRows).toBeLessThanOrEqual(2)
    })
  }

  for (const route of ['/projects/project-1/wbs']) {
    test(`${route} keeps the page fixed and the project header on one row`, async ({
      page,
    }) => {
      await page.goto(route)
      await expect(page.getByRole('region').first()).toBeVisible()
      const metrics = await page.evaluate(() => {
        const main = document.querySelector('main')!
        const header = document.querySelector<HTMLElement>(
          '[class*="compactProjectNav"]',
        )!
        return {
          mainOverflows: main.scrollHeight > main.clientHeight + 1,
          headerClipped: header.scrollWidth > header.clientWidth + 1,
          headerHeight: header.getBoundingClientRect().height,
        }
      })
      expect(metrics.mainOverflows).toBe(false)
      expect(metrics.headerClipped).toBe(false)
      expect(metrics.headerHeight).toBeLessThanOrEqual(56)
    })
  }
})

// #91: long names must not push date columns under the right-pinned actions.
for (const width of [1440, 1024]) {
  test.describe(`lists fit at ${width}px with long names`, () => {
    test.use({ viewport: { width, height: 768 } })
    for (const route of [
      '/projects/project-1/processes',
      '/projects',
      '/jobs',
    ]) {
      test(`${route} has no horizontal scroll`, async ({ page }) => {
        await page.goto(route)
        await padRows(page, 20)
        const metrics = await page.evaluate(() => {
          const scroller = document.querySelector<HTMLElement>(
            'main [class*="tableScroll"]',
          )!
          const cell = scroller.querySelector('tbody td[data-kind="name"]')!
          const target = [...cell.querySelectorAll('button, a, span')].pop()!
          target.textContent =
            '組立工程（機械）サブアセンブリ 1-1 長い名前の表示を確認するための文字列'
          const actions = scroller.querySelector(
            'thead th[data-kind="actions"]',
          )
          const left = actions?.getBoundingClientRect().left ?? Infinity
          return {
            scrollsX: scroller.scrollWidth > scroller.clientWidth + 1,
            covered: [
              ...scroller.querySelectorAll(
                'thead th:not([data-kind="actions"])',
              ),
            ].some((th) => th.getBoundingClientRect().right > left + 1),
          }
        })
        expect(metrics.scrollsX).toBe(false)
        expect(metrics.covered).toBe(false)
      })
    }
  })
}

test('keeps the process number and name visible after widening a column and scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 768 })
  await page.goto('/projects/project-1/processes')
  const scroller = page.locator('main [class*="tableScroll"]')
  await expect(scroller.locator('tbody tr').first()).toBeVisible()
  const handle = scroller
    .getByRole('columnheader', { name: /^予定開始日/ })
    .getByRole('separator')
  await handle.focus()
  for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowRight')
  const result = await scroller.evaluate((element) => {
    element.scrollLeft = element.scrollWidth
    const box = element.getBoundingClientRect()
    const row = element.querySelector('tbody tr')!
    const visible = (cell: Element | null) => {
      if (!cell) return false
      const rect = cell.getBoundingClientRect()
      return rect.left >= box.left - 1 && rect.right <= box.right + 1
    }
    const code = row.querySelector('td[data-kind="code"]')
    const name = row.querySelector('td[data-kind="name"]')
    return {
      scrolled: element.scrollLeft > 0,
      code: visible(code),
      name: visible(name),
      // The name starts where the number ends, so neither is hidden.
      adjacent:
        !!code &&
        !!name &&
        Math.abs(
          code.getBoundingClientRect().right -
            name.getBoundingClientRect().left,
        ) <= 1,
    }
  })
  expect(result).toEqual({
    scrolled: true,
    code: true,
    name: true,
    adjacent: true,
  })
})

test('names the column resize handle outside the sort button', async ({
  page,
}) => {
  await page.goto('/projects')
  const header = page
    .locator('main [class*="tableScroll"]')
    .getByRole('columnheader', { name: '案件番号', exact: true })
  const handle = header.getByRole('separator')
  await expect(handle).toHaveAttribute('aria-label', '案件番号の列幅')
  expect(await handle.evaluate((element) => !!element.closest('button'))).toBe(
    false,
  )
})
