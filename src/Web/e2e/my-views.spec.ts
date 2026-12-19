import { expect, test, type Page } from '@playwright/test'

async function expectPanels(page: Page, width: number) {
  await page.setViewportSize({ width, height: 749 })
  const panels = page.locator('main section')
  await expect(panels).toHaveCount(2)
  const [first, second] = await panels.evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().toJSON()),
  )
  if (width >= 1280) {
    expect(first.right).toBeLessThan(second.left)
    expect(first.top).toEqual(second.top)
  } else {
    expect(first.bottom).toBeLessThan(second.top)
    expect(first.left).toEqual(second.left)
  }
  expect(second.right).toBeLessThanOrEqual(width)
  expect(
    await page.evaluate(() => document.scrollingElement!.scrollHeight),
  ).toBe(749)
  await panels.last().scrollIntoViewIfNeeded()
  await expect(panels.last()).toBeInViewport()
}

test('tracks delays, drills into overloads and restores a customized view', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'))
  await page.goto('/my-views')
  await expect(page.getByRole('table', { name: '遅れ・要確認' })).toContainText(
    '遅延',
  )
  await expectPanels(page, 1440)
  await expectPanels(page, 1024)
  await page.getByLabel('ビュー', { exact: true }).selectOption('balancing')
  const date = page.getByLabel('日付', { exact: true })
  await expect(date.locator('option:checked')).toContainText('過負荷')
  const contributors = page.getByRole('table', { name: '寄与工程' })
  await expect(contributors.getByRole('link').first()).toHaveAttribute(
    'href',
    /\/projects\/project-4\/processes\//,
  )
  await expect(page.locator('canvas').first()).toBeVisible()
  await expectPanels(page, 1024)
  await expectPanels(page, 1440)
  await page.getByRole('button', { name: '日付の選択を解除' }).click()
  await expect(date).toHaveValue('all')
  await page.getByRole('button', { name: '名前を付けて保存' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('ビュー名').fill('負荷の調査')
  await dialog.getByRole('button', { name: '寄与工程を上へ' }).click()
  await dialog.getByRole('button', { name: '資源負荷グラフを外す' }).click()
  await dialog.getByRole('button', { name: '工程一覧を追加' }).click()
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.goto('/my-views')
  await expect(
    page.getByLabel('ビュー', { exact: true }).locator('option:checked'),
  ).toHaveText('負荷の調査')
  await expect(page.locator('main h2')).toHaveText(['寄与工程', '工程一覧'])
  await contributors.getByRole('link').first().click()
  await expect(page).toHaveURL(/\/projects\/project-4\/processes\//)
  await expect(
    page.getByRole('heading', { name: '工程詳細', exact: true }).first(),
  ).toBeAttached()
})

test('keeps the load and contribution panels reachable in English and dark mode', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'))
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.goto('/my-views?view=balancing')
  await expect(
    page.getByRole('table', { name: 'Contributing processes' }),
  ).toBeVisible()
  await expect(page.locator('canvas').first()).toBeVisible()
  await expectPanels(page, 1440)
  await expectPanels(page, 1024)
})
