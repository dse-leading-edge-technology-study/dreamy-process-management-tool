import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({ viewport: { width: 1440, height: 700 } })

const width = (locator: Locator) =>
  locator.evaluate((element) => element.getBoundingClientRect().width)

// Column widths the stub API has saved for a table.
const savedWidths = (page: Page, tableId: string) =>
  page.evaluate(
    (id) =>
      new Promise<number[]>((resolve, reject) => {
        const open = indexedDB.open('process-workspace-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const read = open.result
            .transaction('metadata')
            .objectStore('metadata')
            .get('preferences')
          read.onerror = () => reject(read.error)
          read.onsuccess = () => {
            open.result.close()
            const widths: Record<string, Record<string, number>> = read.result
              ?.value?.tableColumnWidths ?? {}
            resolve(Object.values(widths[id] ?? {}))
          }
        }
      }),
    tableId,
  )

// Waits until the width shown by a resize handle has been saved, instead of a
// fixed delay (saves wait for other preference saves to finish).
async function expectWidthSaved(page: Page, tableId: string, handle: Locator) {
  const value = Number(await handle.getAttribute('aria-valuenow'))
  await expect.poll(() => savedWidths(page, tableId)).toContain(value)
}

async function dragBy(page: Page, handle: Locator, distance: number) {
  const box = (await handle.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + distance / 2, y)
  await page.mouse.move(x + distance, y)
  await page.mouse.up()
}

test('resizes alert columns by drag and keyboard, keeps them after reload and resets them', async ({
  page,
}) => {
  await page.goto('/alerts')
  const scroller = page.locator('main [class*="tableScroll"]')
  const headers = scroller.locator('thead th')
  await expect(scroller.locator('tbody tr').first()).toBeVisible()
  const initial = await headers.evaluateAll((cells) =>
    cells.map((cell) => cell.getBoundingClientRect().width),
  )
  const target = headers.nth(2)
  const handle = target.locator('[role="separator"]')
  await dragBy(page, handle, 240)
  const dragged = await width(target)
  expect(dragged).toBeGreaterThan(initial[2] + 200)

  // Wider columns scroll the table sideways instead of overlapping.
  const layout = await scroller.evaluate((element) => {
    // Sticky columns cover the scrolled columns by design.
    const cells = [
      ...element.querySelectorAll(
        'thead th:not([data-pinned], [data-kind="selection"], [data-kind="actions"])',
      ),
    ].map((cell) => cell.getBoundingClientRect())
    return {
      overflows: element.scrollWidth > element.clientWidth,
      overlaps: cells.some(
        (cell, index) => index > 0 && cells[index - 1].right > cell.left + 1,
      ),
    }
  })
  expect(layout.overflows).toBe(true)
  expect(layout.overlaps).toBe(false)

  // The identifying column and the actions column stay in view.
  const pinned = await scroller.evaluate(async (element) => {
    element.scrollLeft = element.scrollWidth
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const box = element.getBoundingClientRect()
    const first = element
      .querySelector('thead th[data-pinned="true"]')!
      .getBoundingClientRect()
    const actions = element
      .querySelector('thead th[data-kind="actions"]')!
      .getBoundingClientRect()
    return {
      scrolled: element.scrollLeft,
      firstLeft: first.left - box.left,
      actionsRight: box.right - actions.right,
    }
  })
  expect(pinned.scrolled).toBeGreaterThan(0)
  expect(pinned.firstLeft).toBeGreaterThanOrEqual(0)
  expect(pinned.firstLeft).toBeLessThan(48)
  expect(pinned.actionsRight).toBeGreaterThanOrEqual(0)
  expect(pinned.actionsRight).toBeLessThan(24)

  await handle.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => width(target)).toBeGreaterThan(dragged + 8)
  const resized = await width(target)

  // Changes are saved shortly after the last one.
  await expectWidthSaved(page, 'alerts', handle)
  await page.reload()
  await expect(scroller.locator('tbody tr').first()).toBeVisible()
  await expect.poll(() => width(target)).toBeCloseTo(resized, 0)

  await page.getByRole('button', { name: '列幅を元に戻す' }).click()
  await expect(
    page.getByRole('button', { name: '列幅を元に戻す' }),
  ).toHaveCount(0)
  const restored = await headers.evaluateAll((cells) =>
    cells.map((cell) => cell.getBoundingClientRect().width),
  )
  restored.forEach((value, index) =>
    expect(Math.abs(value - initial[index])).toBeLessThanOrEqual(1),
  )
})

test('shares dragged process column widths with the display settings', async ({
  page,
}) => {
  await page.goto('/projects/project-1/processes')
  const header = page.getByRole('columnheader', { name: '状態', exact: true })
  await expect(header).toBeVisible()
  await dragBy(page, header.locator('[role="separator"]'), 100)
  const dragged = Math.round(await width(header))
  await page.getByRole('button', { name: '表示列', exact: true }).click()
  await page.getByRole('menuitem', { name: '列の並び順と幅' }).click()
  await expect(
    page.getByRole('spinbutton', { name: '状態の列幅' }),
  ).toHaveValue(String(dragged))
})

test('resizes gantt label columns and keeps them after reload', async ({
  page,
}) => {
  await page.goto('/projects/project-1/gantt')
  const region = page.getByRole('region', { name: 'ガント', exact: true })
  const handles = region.locator('[class*="labelHeader"] [role="separator"]')
  await expect(handles.first()).toBeVisible()
  const header = region.locator('[class*="labelHeader"]').first()
  const initial = await width(header)
  await dragBy(page, handles.first(), 120)
  await expect.poll(() => width(header)).toBeGreaterThan(initial + 100)
  const resized = await width(header)
  await expectWidthSaved(page, 'processes-gantt', handles.first())
  await page.reload()
  await expect.poll(() => width(header)).toBeCloseTo(resized, 0)
  await region.getByRole('button', { name: '列幅を元に戻す' }).click()
  await expect.poll(() => width(header)).toBeCloseTo(initial, 0)
})

test('keeps gantt header and row label columns aligned and within the pane', async ({
  page,
}) => {
  await page.goto('/projects/project-1/gantt')
  const region = page.getByRole('region', { name: 'ガント', exact: true })
  const headers = region.locator('[class*="labelHeader"]')
  const handles = headers.locator('[role="separator"]')
  await expect(handles.first()).toBeVisible()
  const cells = region
    .locator('[class*="labelText"] > [class*="labelColumns"]')
    .first()
    .locator(':scope > span')
  const edges = async () => {
    const result: number[][] = []
    for (const locator of [headers, cells]) {
      const boxes = await locator.evaluateAll((elements) =>
        elements.map((element) => {
          const box = element.getBoundingClientRect()
          return [Math.round(box.left), Math.round(box.right)]
        }),
      )
      result.push(boxes.flat())
    }
    return result
  }
  await dragBy(page, handles.first(), 80)
  // The reset button appears in front of the header columns.
  await expect(
    region.getByRole('button', { name: '列幅を元に戻す' }),
  ).toBeVisible()
  await expect
    .poll(async () => {
      const [header, row] = await edges()
      return header.every((edge, index) => Math.abs(edge - row[index]) <= 1)
    })
    .toBe(true)
  // Widening every column keeps the last column and its handle in the pane.
  const count = await handles.count()
  for (let index = 0; index < count; index++) {
    await handles.nth(index).focus()
    await page.keyboard.press('End')
  }
  const corner = region.locator('[class*="corner"]').first()
  // The widths settle after the layout catches up with the key presses.
  await expect
    .poll(async () => {
      const paneRight = await corner.evaluate(
        (element) => element.getBoundingClientRect().right,
      )
      const lastHandleRight = await handles
        .last()
        .evaluate((element) => element.getBoundingClientRect().right)
      return lastHandleRight <= paneRight
    })
    .toBe(true)
  await expect
    .poll(async () => {
      const [header, row] = await edges()
      return header.every((edge, index) => Math.abs(edge - row[index]) <= 1)
    })
    .toBe(true)
})
