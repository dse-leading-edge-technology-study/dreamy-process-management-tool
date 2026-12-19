import { expect, test } from '@playwright/test'

async function openCapacity(
  page: import('@playwright/test').Page,
  project: string,
) {
  await page.goto(`/capacity?projectId=${project}`)
  await page.getByLabel('開始日').fill('2026-10-05')
  await page.getByLabel('完了日').fill('2026-12-01')
}

test('keeps the timeline usable when the chart contains many warnings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await openCapacity(page, 'project-2')
  await page.getByRole('button', { name: /グラフ形式/ }).click()
  await page.getByRole('option', { name: '負荷率' }).click()
  const chart = page.getByRole('region', { name: '負荷率' })
  await expect(
    chart.getByRole('img', { name: '作業班 2 · 負荷率 (%)' }),
  ).toBeVisible()
  await chart.evaluate((element) => {
    const figure = element.querySelector('figure')
    if (!figure) throw new Error('chart figure is missing')
    for (let i = 0; i < 100; i++) {
      const warning = document.createElement('div')
      warning.textContent = `2026-11-16: 能力なし ${i}`
      figure.append(warning)
    }
  })
  await expect
    .poll(() =>
      chart.evaluate((element) => element.scrollHeight > element.clientHeight),
    )
    .toBe(true)
  const timeline = page.getByRole('region', { name: '負荷', exact: true })
  await timeline.evaluate((element) => {
    element.scrollLeft = 36 * 42
  })
  const cell = timeline.getByRole('button', {
    name: /作業班 2.*2026-11-16.*能力なし/,
  })
  await expect(cell).toBeInViewport()
  await cell.click()
  await expect(page.getByRole('dialog', { name: '寄与工程' })).toBeVisible()
})

test('opens the contributing processes from the capacity timeline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await openCapacity(page, 'project-2')
  const timeline = page.getByRole('region', { name: '負荷' })
  await timeline.evaluate((element) => {
    element.scrollLeft = 36 * 42
  })
  const cell = page.getByRole('button', {
    name: /作業班 2.*2026-11-16.*能力なし/,
  })
  await cell.click()
  const details = page.getByRole('dialog', { name: '寄与工程' })
  await expect(details.getByText('寄与工程数')).toBeVisible()
  await details.getByRole('button', { name: '閉じる' }).click()
  await expect(cell).toBeFocused()
  await cell.press('Enter')
  await details
    .getByRole('row')
    .filter({ hasText: 'PJ-2026-002-4' })
    .getByRole('button', { name: '物流ライン構築' })
    .click()
  await expect(page).toHaveURL(/\/projects\/project-2\/processes\/process-2-4$/)
})

test('scrolls to dates outside the initial viewport with the resource label visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await openCapacity(page, 'project-1')
  const timeline = page.getByRole('region', { name: '負荷' })
  await expect(timeline.getByText('作業班 1', { exact: true })).toBeVisible()
  const result = timeline.getByRole('button', {
    name: /作業班 1.*2026-11-16.*100%.*高負荷/,
  })
  await expect(result).not.toBeInViewport()
  await timeline.evaluate((element) => {
    element.scrollLeft = 36 * 42
  })
  await expect(result).toBeInViewport()
  await expect(timeline.getByText('作業班 1', { exact: true })).toBeInViewport()
})

test('shows whole load ratios in day cells with details on hover', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await openCapacity(page, 'project-1')
  const timeline = page.getByRole('region', { name: '負荷' })
  await expect(page.getByText('マスの数値は負荷率（%）')).toBeVisible()
  const cell = timeline.getByRole('button', {
    name: /作業班 1.*2026-11-16.*100%.*高負荷/,
  })
  await timeline.evaluate((element) => {
    element.scrollLeft = 36 * 42
  })
  await expect(cell).toHaveText('100')
  const cells = timeline.locator('button[data-load]')
  await expect(cells.first()).toBeVisible()
  const clipped = await cells.evaluateAll((elements) =>
    elements
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => element.textContent),
  )
  expect(clipped).toEqual([])
  const capped = await cells.first().evaluate((element) => {
    const probe = element.cloneNode() as HTMLElement
    probe.textContent = '9999+'
    probe.setAttribute('data-long', '')
    element.after(probe)
    const fits = probe.scrollWidth <= probe.clientWidth
    probe.remove()
    return fits
  })
  expect(capped).toBe(true)
  await cell.hover()
  const tooltip = page.getByRole('tooltip')
  await expect(tooltip).toContainText('負荷率: 100%')
  await expect(tooltip).toContainText('計画工数')
  await expect(tooltip).toContainText('有効工数')
  await expect(cell).toHaveAttribute('aria-describedby', /.+/)
  const box = await tooltip.boundingBox()
  if (!box) throw new Error('tooltip has no box')
  await page.mouse.move(box.x + 8, box.y + 8, { steps: 8 })
  await page.waitForTimeout(300)
  await expect(tooltip).toContainText('負荷率: 100%')
})

test('keeps the tooltip while keyboard focus scrolls the timeline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await openCapacity(page, 'project-1')
  const timeline = page.getByRole('region', { name: '負荷' })
  const cells = timeline.locator('button[data-load]')
  await expect(cells.first()).toBeVisible()
  const name = await cells.evaluateAll((elements) => {
    const region = elements[0].closest('[role="region"]')
    const right = region?.getBoundingClientRect().right ?? 0
    return elements
      .find((element) => element.getBoundingClientRect().left >= right)
      ?.getAttribute('aria-label')
  })
  expect(name).toBeTruthy()
  const target = timeline.getByRole('button', { name: name ?? '', exact: true })
  await expect(target).not.toBeInViewport()
  await target.focus()
  await expect(target).toBeFocused()
  await expect
    .poll(() => timeline.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0)
  await page.waitForTimeout(300)
  await expect(target).toBeInViewport()
  const tooltip = page.getByRole('tooltip')
  await expect(tooltip).toBeVisible()
  await expect(target).toHaveAttribute(
    'aria-describedby',
    (await tooltip.getAttribute('id')) ?? '',
  )
})
