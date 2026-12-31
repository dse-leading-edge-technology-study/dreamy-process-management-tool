import { expect, test, type Page } from '@playwright/test'

const longProcessName =
  '基本設計 作業 1-5 社内レビューおよび顧客承認取得 / '.repeat(8)

async function columnWidths(page: Page) {
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  return page
    .locator('main thead th')
    .evaluateAll((cells) =>
      cells.map((cell) => cell.getBoundingClientRect().width),
    )
}

async function expectLongProcessNameEllipsis(page: Page) {
  const label = page
    .locator('main tbody tr td[data-kind="name"] button > span')
    .first()
  await expect(label).toBeVisible()
  await label.evaluate((element, name) => {
    element.textContent = name
  }, longProcessName)

  const metrics = await label.evaluate((element) => {
    const button = element.closest('button')
    const textNode = element.firstChild
    if (!button || !textNode) throw new Error('Process name label is missing')
    const range = document.createRange()
    range.setStart(textNode, 0)
    range.setEnd(textNode, 1)
    const firstCharacter = range.getBoundingClientRect()
    const labelRect = element.getBoundingClientRect()
    const labelStyle = getComputedStyle(element)
    const buttonStyle = getComputedStyle(button)
    return {
      firstCharacterLeft: firstCharacter.left,
      firstCharacterRight: firstCharacter.right,
      labelLeft: labelRect.left,
      labelRight: labelRect.right,
      buttonContentLeft:
        button.getBoundingClientRect().left +
        parseFloat(buttonStyle.borderLeftWidth) +
        parseFloat(buttonStyle.paddingLeft),
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      overflow: labelStyle.overflowX,
      textOverflow: labelStyle.textOverflow,
      whiteSpace: labelStyle.whiteSpace,
      justifyContent: buttonStyle.justifyContent,
    }
  })

  expect(['flex-start', 'flow-start']).toContain(metrics.justifyContent)
  expect(metrics.labelLeft).toBeCloseTo(metrics.buttonContentLeft, 0)
  expect(metrics.overflow).toBe('hidden')
  expect(metrics.textOverflow).toBe('ellipsis')
  expect(metrics.whiteSpace).toBe('nowrap')
  expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth)
  expect(metrics.firstCharacterLeft).toBeGreaterThanOrEqual(
    metrics.labelLeft - 0.5,
  )
  expect(metrics.firstCharacterRight).toBeLessThanOrEqual(
    metrics.labelRight + 0.5,
  )
}

test('gives surplus width to the name column instead of the code column', async ({
  page,
}) => {
  const measure = async (width: number) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/projects/project-1/processes')
    const [selection, code, name] = await columnWidths(page)
    const codeCell = page.locator('main tbody tr td:nth-child(2)').first()
    const lineHeight = await codeCell.evaluate(
      (cell) => parseFloat(getComputedStyle(cell).lineHeight) || 20,
    )
    expect((await codeCell.boundingBox())!.height).toBeLessThan(lineHeight * 2)
    return { selection, code, name }
  }
  const narrow = await measure(1440)
  const wide = await measure(2560)
  for (const widths of [narrow, wide]) {
    expect(widths.selection).toBeLessThanOrEqual(48)
    expect(widths.code).toBeLessThan(200)
  }
  expect(Math.abs(wide.code - narrow.code)).toBeLessThanOrEqual(1)
  expect(wide.name - narrow.name).toBeGreaterThan(1000)
})

for (const width of [1440, 1024]) {
  test(`ellipsizes long process names without clipping their start at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 693 })
    await page.goto('/projects/project-1/processes')
    await expectLongProcessNameEllipsis(page)
  })
}

test('ellipsizes long process names when the name column is narrowed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 693 })
  await page.goto('/projects/project-1/processes')
  const header = page.locator('main thead th[data-kind="name"]').first()
  const resizeHandle = header.getByRole('separator')
  await expect(resizeHandle).toBeVisible()
  await resizeHandle.focus()
  await page.keyboard.press('Home')
  await expect(resizeHandle).toHaveAttribute('aria-valuenow', '136')
  await expectLongProcessNameEllipsis(page)
})

for (const width of [1024, 1440]) {
  test(`preserves each tree level and readable text at minimum width (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 1024 ? 768 : 749 })
    await page.goto('/projects/project-1/processes')
    await expect(page.locator('main tbody tr').first()).toBeVisible()
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('process-workspace-v1')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const db = open.result
            const tx = db.transaction('entities', 'readwrite')
            const store = tx.objectStore('entities')
            for (let i = 1; i <= 5; i++) {
              const read = store.get('processes:process-1-' + i)
              read.onsuccess = () => {
                const process = read.result.entity
                process.parentId = i === 1 ? null : 'process-1-' + (i - 1)
                process.name = '階層' + i + 'の長い工程名'.repeat(5)
                process.names = { ja: process.name, en: process.name }
                store.put(read.result)
              }
            }
            tx.oncomplete = () => {
              db.close()
              resolve()
            }
            tx.onerror = () => reject(tx.error)
          }
        }),
    )
    await page.reload()
    const handle = page
      .locator('main th[data-kind=name]')
      .getByRole('separator')
    await handle.press('Home')
    const names = page
      .locator('main td[data-kind=name] button > span')
      .filter({ hasText: '階層' })
    await expect(names).toHaveCount(5)
    const metrics = await names.evaluateAll((elements) =>
      elements
        .map((el) => ({
          name: el.textContent,
          left: el.getBoundingClientRect().left,
          width: el.clientWidth,
          clipped:
            el.scrollWidth > el.clientWidth &&
            getComputedStyle(el).textOverflow === 'ellipsis',
          inside:
            el.getBoundingClientRect().right <=
            el.closest('td')!.getBoundingClientRect().right,
        }))
        .sort((a, b) => a.name!.localeCompare(b.name!)),
    )
    for (const [depth, metric] of metrics.entries()) {
      expect(metric.left - metrics[0].left).toBeCloseTo(depth * 16, 0)
      expect(metric.width).toBeGreaterThanOrEqual(44)
      expect(metric.inside && metric.clipped).toBe(true)
    }
  })
}

test('indents child process names to the right of their parent', async ({
  page,
}) => {
  await page.goto('/projects/project-1/processes')
  const rows = page.locator('main tbody tr')
  const parentName = rows.locator('td:nth-child(3) [data-parent="true"]')
  const childName = rows.locator('td:nth-child(3) [data-parent="false"]')
  const left = (name: typeof parentName) =>
    name.first().evaluate((el) => el.getBoundingClientRect().left)
  await expect(parentName.first()).toBeVisible()
  expect(await left(childName)).toBeGreaterThan(await left(parentName))
  const toggle = rows.first().getByRole('button', { expanded: true })
  await toggle.click()
  await rows
    .first()
    .getByRole('button', { name: /を展開$/ })
    .click()
  await expect(toggle).toBeVisible()
  expect(await left(childName)).toBeGreaterThan(await left(parentName))
})

test('shows process columns once in the side-by-side view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/projects/project-4/processes?from=2026-10-01&to=2027-03-31')
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  await page.getByText('表示', { exact: true }).click()
  await page.getByRole('button', { name: '左右分割' }).click()
  const list = page.getByRole('region', { name: '工程一覧' })
  const gantt = page
    .getByRole('region', { name: 'ガントのみ' })
    .getByRole('region')
  await expect(gantt).toBeVisible()
  const firstRow = list.locator('tbody tr').first()
  const code = await firstRow.locator('td:nth-child(2) button').innerText()
  await expect(gantt.getByText(code, { exact: true })).toHaveCount(0)
  await expect(gantt.getByRole('checkbox')).toHaveCount(0)
  const top = (row: ReturnType<typeof page.locator>) =>
    row.evaluate((el) => Math.round(el.getBoundingClientRect().top))
  expect(await top(gantt.locator('[data-has-milestones]').first())).toBe(
    await top(firstRow),
  )

  const listScroller = list.locator('div:has(> table)').first()
  await listScroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect
    .poll(() => gantt.evaluate((el) => Math.round(el.scrollTop)))
    .toBeGreaterThan(0)
  const [listScroll, ganttScroll] = await Promise.all([
    listScroller.evaluate((el) => el.scrollTop),
    gantt.evaluate((el) => el.scrollTop),
  ])
  expect(Math.abs(listScroll - ganttScroll)).toBeLessThanOrEqual(1)
})

test('keeps Gantt row labels when narrow screens stack the side-by-side panes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 700, height: 900 })
  await page.goto('/projects/project-1/processes?from=2026-11-01&to=2026-11-30')
  const list = page.getByRole('region', { name: '工程一覧' })
  await expect(list.locator('tbody tr').first()).toBeVisible()
  const code = await list
    .locator('tbody tr td:nth-child(2) button')
    .first()
    .innerText()
  await page.getByText('表示', { exact: true }).click()
  await page.getByRole('button', { name: '左右分割' }).click()
  const gantt = page.getByRole('region', { name: 'ガントのみ' })
  await expect(gantt.getByText(code, { exact: true })).toBeVisible()
  await expect(
    page.getByRole('separator', { name: '一覧とガントの境界' }),
  ).toHaveCount(0)
})

test('stretches the list table to the bottom of its pane', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 760 })
  await page.goto('/projects/project-1/processes')
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  const pane = page.getByRole('region', { name: '工程一覧のみ', exact: true })
  const bottom = (selector: string) =>
    pane.evaluate(
      (el, selector) =>
        (selector ? el.querySelector(selector)! : el).getBoundingClientRect()
          .bottom,
      selector,
    )
  expect(
    (await bottom('')) - (await bottom('div:has(> table)')),
  ).toBeLessThanOrEqual(2)
})

for (const viewport of [
  { width: 1440, height: 749 },
  { width: 1024, height: 768 },
]) {
  test(`keeps scrolling inside the process list at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto('/projects/project-1/processes')
    const list = page.getByRole('region', { name: '工程一覧のみ', exact: true })
    const marker = list.getByText('Σ', { exact: true }).first()
    await expect(marker).toBeVisible()
    // Pad the short stub table with real aggregated row markup.
    await marker.evaluate((el) => {
      const row = el.closest('tr')!
      const body = row.closest('tbody')!
      while (body.rows.length < 60) body.appendChild(row.cloneNode(true))
    })
    const documentOverflow = () =>
      page.evaluate(() => {
        const root = document.scrollingElement!
        return root.scrollHeight - root.clientHeight
      })
    expect(await documentOverflow()).toBe(0)

    const scroller = list.locator('div:has(> table)')
    const bottom = await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight
      return {
        scrollTop: el.scrollTop,
        maxScrollTop: el.scrollHeight - el.clientHeight,
      }
    })
    expect(bottom.scrollTop).toBeGreaterThan(0)
    expect(bottom.scrollTop).toBe(bottom.maxScrollTop)

    await scroller.hover()
    const wheel = page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.addEventListener(
            'wheel',
            () =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            { once: true },
          )
        }),
    )
    await page.mouse.wheel(0, 600)
    await wheel
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })
}

test('keeps the list pane readable when narrow screens stack the side-by-side panes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 700, height: 600 })
  await page.goto('/projects/project-1/processes')
  const list = page.getByRole('region', { name: '工程一覧のみ', exact: true })
  await expect(list.locator('tbody tr').first()).toBeVisible()
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await page.getByRole('button', { name: '左右分割' }).click()
  const gantt = page.getByRole('region', { name: 'ガントのみ', exact: true })
  await expect(gantt).toBeVisible()
  const listHeight = (await list.boundingBox())!.height
  const ganttHeight = (await gantt.boundingBox())!.height
  expect(listHeight).toBeGreaterThan(ganttHeight / 2)
})

test('keeps the timeline scale label on one line', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/projects/project-1/processes')
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await page.getByRole('button', { name: 'ガントのみ', exact: true }).click()
  const label = page.locator('main .react-aria-Label', { hasText: '表示単位' })
  const { height, lineHeight } = await label.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    lineHeight: parseFloat(getComputedStyle(el).lineHeight),
  }))
  expect(height).toBeLessThan(lineHeight * 1.5)
})

async function expectGanttAtPaneBottom(page: Page) {
  const timeline = page.getByRole('region', { name: 'ガント', exact: true })
  await expect(timeline.locator('[data-has-milestones]').first()).toBeVisible()
  const bounds = await timeline.evaluate((viewport) => {
    const pane = viewport.parentElement!
    viewport.scrollLeft = viewport.scrollWidth
    return {
      bottom: viewport.getBoundingClientRect().bottom,
      paneBottom: pane.getBoundingClientRect().bottom,
      outerOverflow: pane.scrollHeight - pane.clientHeight,
      left: viewport.scrollLeft,
    }
  })
  expect(bounds.left).toBeGreaterThan(0)
  expect(Math.abs(bounds.paneBottom - bounds.bottom)).toBeLessThanOrEqual(2)
  expect(bounds.paneBottom).toBeLessThanOrEqual(page.viewportSize()!.height)
  expect(bounds.outerOverflow).toBe(0)
}

const ganttRange = 'from=2026-10-01&to=2027-03-31'
for (const [scenario, path] of [
  ['few rows', '/projects/project-3/gantt?'],
  ['many rows', '/projects/project-4/gantt?'],
  ['selected projects', '/cross-projects/gantt?projects=project-2,project-3&'],
]) {
  test(`keeps the Gantt scrollbar at the pane bottom with ${scenario}`, async ({
    page,
  }) => {
    await page.goto(path + ganttRange)
    for (const viewport of [
      { width: 1440, height: 749 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(viewport)
      await expectGanttAtPaneBottom(page)
    }
  })
}

test('keeps the Gantt scrollbar visible when panes are stacked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-4/gantt?' + ganttRange)
  const view = page.getByText('表示', { selector: 'summary', exact: true })
  await view.click()
  await page.getByRole('button', { name: '上下分割' }).click()
  await expectGanttAtPaneBottom(page)
  await page.setViewportSize({ width: 700, height: 749 })
  await expectGanttAtPaneBottom(page)
  await view.click()
  await page.getByRole('button', { name: '左右分割' }).click()
  await expectGanttAtPaneBottom(page)
})

test('Gantt shares row expansion and visible levels with the process list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-4/gantt?from=2026-10-01&to=2026-11-10')
  const gantt = page.getByRole('region', { name: 'ガント', exact: true })
  const named = (name: string) =>
    gantt.getByRole('button', { name, exact: true })
  const root = named('基本設計')
  const group = named('基本設計 第1群')
  const leaf = named('基本設計 作業 1-1')
  await expect(leaf).toBeVisible()
  await expect(
    gantt.locator('[data-parent=true][data-status]').first(),
  ).toBeAttached()
  const left = async (row: typeof root) => (await row.boundingBox())!.x
  expect((await left(group)) - (await left(root))).toBeCloseTo(16, 0)
  expect((await left(leaf)) - (await left(group))).toBeCloseTo(16, 0)
  await named('基本設計 第1群を折畳').press('Enter')
  await expect(named('基本設計 第1群を展開')).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(leaf).toHaveCount(0)
  await expect(named('基本設計 作業 2-1')).toBeVisible()
  await page.getByText('表示', { exact: true }).click()
  await page.getByRole('button', { name: '工程一覧のみ', exact: true }).click()
  const list = page.getByRole('region', { name: '工程一覧のみ', exact: true })
  await expect(
    list.getByRole('button', { name: '基本設計 第1群を展開' }),
  ).toBeVisible()
  await expect(
    list.getByRole('button', { name: '基本設計 作業 1-1', exact: true }),
  ).toHaveCount(0)
  await page.getByText('表示', { exact: true }).click()
  await page.getByLabel('工程の表示階層').selectOption('2')
  await page.getByRole('button', { name: 'ガントのみ', exact: true }).click()
  await expect(group).toBeVisible()
  await expect(named('基本設計 作業 2-1')).toHaveCount(0)
  await named('基本設計 第1群を展開').click()
  await expect(leaf).toBeVisible()
})

test('sorts beyond the first page from the keyboard and restores the tree', async ({
  page,
}) => {
  await page.goto('/projects/project-4/processes')
  const header = page.getByRole('columnheader', {
    name: '工程番号',
    exact: true,
  })
  const button = header.getByRole('button', { name: '工程番号', exact: true })
  const first = page.locator('main tbody tr').first()
  await button.press('Enter')
  await expect(header).toHaveAttribute('aria-sort', 'ascending')
  await expect(first).toContainText('PJ-2026-004-1')
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(first).toContainText('PJ-2026-004-6-5-5')
  await expect(button).toBeFocused()
  await page.getByRole('button', { name: '階層の順に戻す' }).click()
  await expect(first).toContainText('PJ-2026-004-1')
  await expect(first.locator('button[aria-expanded]')).toHaveAttribute(
    'aria-expanded',
    'true',
  )
})
