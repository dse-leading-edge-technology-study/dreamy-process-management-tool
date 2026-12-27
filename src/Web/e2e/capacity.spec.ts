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
  const contribution = details
    .getByRole('row')
    .filter({ hasText: 'PJ-2026-002-4' })
  await expect(
    contribution.getByRole('cell', { name: '8', exact: true }),
  ).toBeVisible()
  for (const text of ['物流ライン構築', 'PJ-2026-002-4']) {
    const cell = contribution.getByRole('cell', { name: text, exact: true })
    await expect(cell).toBeVisible()
    expect(
      await cell.evaluate((node) => node.getBoundingClientRect().height),
    ).toBeLessThan(60)
  }
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/capacity-contribution.png',
  })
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

for (const width of [1440, 1280, 1024]) {
  test(`keeps chart controls aligned and scrolls only visible plots at ${width}px`, async ({
    page,
  }) => {
    const english = width === 1280
    const height = width === 1024 ? 768 : 749
    await page.setViewportSize({ width, height })
    if (english) {
      await page.goto('/settings')
      await page.getByLabel('言語', { exact: true }).selectOption('en')
      await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
      await page.getByRole('button', { name: '保存', exact: true }).click()
      await expect(
        page.getByRole('heading', { name: 'Settings' }),
      ).toBeVisible()
    }
    await page.goto('/capacity')
    const grid = page.getByRole('region', {
      name: english ? /Planned effort/ : '計画工数と有効工数',
    })
    await expect(grid.getByRole('img').first()).toBeVisible()
    const chart = page.getByRole('button', {
      name: english ? /Chart type/ : /グラフ形式/,
    })
    const scale = page.getByRole('button', {
      name: english ? /Scale/ : /表示単位/,
    })
    const box = await chart.boundingBox()
    const adjacent = await scale.boundingBox()
    expect(box!.height).toBe(32)
    expect(box!.y).toBe(adjacent!.y)
    expect(box!.height).toBe(adjacent!.height)
    expect(
      await page.evaluate(() => document.scrollingElement!.scrollHeight),
    ).toBe(height)
    const plots = grid.getByRole('img')
    expect(await plots.count()).toBeLessThanOrEqual(6)
    const first = await plots.first().getAttribute('aria-label')
    await grid.focus()
    await grid.press('End')
    await expect(
      grid.getByRole('img', { name: first!, exact: true }),
    ).toHaveCount(0)
    await expect(plots.last()).toBeInViewport()
    expect(
      await page.evaluate(() => document.scrollingElement!.scrollHeight),
    ).toBe(height)
  })
}

test('restores the saved chart and scope and honors an explicit URL override', async ({
  page,
}) => {
  await page.goto('/settings')
  await page.getByLabel('グラフ形式').selectOption('ratio')
  await page.getByLabel('集計範囲').selectOption('project-1')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('保存しました', { exact: true })).toBeVisible()
  await page.goto('/capacity')
  await page.reload()
  const timeline = page.getByRole('region', { name: '負荷', exact: true })
  await expect(
    page.getByRole('region', { name: '負荷率', exact: true }),
  ).toBeVisible()
  await expect(timeline.getByText('作業班 1', { exact: true })).toBeVisible()
  await expect(timeline.getByText('作業班 2', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /グラフ形式/ }).click()
  await page.getByRole('option', { name: '工数', exact: true }).click()
  await expect(
    page.getByRole('region', { name: '計画工数と有効工数' }),
  ).toBeVisible()
  await page.getByRole('button', { name: /案件/ }).click()
  await page.getByRole('option', { name: '全案件' }).click()
  await expect(timeline.getByText('作業班 2', { exact: true })).toBeVisible()
  await page.reload()
  await expect(timeline.getByText('作業班 2', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('region', { name: '負荷率', exact: true }),
  ).toBeVisible()
})

test('負荷方針で親工程と工数未入力の扱いを個別に選び、下書きを再度開ける', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1220, height: 820 })
  const edit = async () => {
    await page.goto('/admin?kind=capacity-policy')
    await page.getByRole('button', { name: '負荷方針', exact: true }).click()
  }
  await edit()
  const editor = page.getByRole('dialog', { name: '編集', exact: true })
  const scope = editor.getByLabel('負荷に含める工程')
  const missing = editor.getByLabel('未入力工数の扱い')
  await expect(scope).toHaveValue('leaves')
  await expect(missing).toHaveValue('partial')
  await scope.selectOption('unassigned')
  await missing.selectOption('unknown-total')
  await editor.getByRole('button', { name: '下書き保存', exact: true }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
  await edit()
  await expect(scope).toHaveValue('unassigned')
  await expect(missing).toHaveValue('unknown-total')
  await expect(missing.locator('option:checked')).toHaveText('合計を不明にする')
  await missing.scrollIntoViewIfNeeded()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/capacity-policy.png',
  })
})
