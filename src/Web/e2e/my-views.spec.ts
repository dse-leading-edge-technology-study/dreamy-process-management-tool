import { expect, test, type Page } from '@playwright/test'

async function expectPanels(page: Page, width: number) {
  await page.setViewportSize({ width, height: 749 })
  const panels = page.locator('main section')
  await expect(panels).toHaveCount(2)
  await expect
    .poll(() =>
      panels.evaluateAll((nodes, width) => {
        const [first, second] = nodes.map((node) =>
          node.getBoundingClientRect(),
        )
        return (
          second.right <= width &&
          (width >= 1280
            ? first.right < second.left && first.top === second.top
            : first.bottom < second.top && first.left === second.left)
        )
      }, width),
    )
    .toBe(true)
  expect(
    await page.evaluate(() => document.scrollingElement!.scrollHeight),
  ).toBe(749)
  await panels.last().scrollIntoViewIfNeeded()
  await expect(panels.last()).toBeInViewport()
}

async function expectProcessTables(page: Page, width: number) {
  await expectPanels(page, width)
  const tables = page.getByRole('main').getByRole('table')
  await expect
    .poll(() =>
      tables.evaluateAll((nodes) =>
        nodes.map((table) => {
          const viewport = table.parentElement!
          const first = table.querySelector('tbody tr')!
          return {
            overflow: viewport.scrollWidth - viewport.clientWidth,
            links: first.querySelectorAll('a').length,
            icons: first.querySelectorAll('[role="img"]').length,
          }
        }),
      ),
    )
    .toEqual(Array(2).fill({ overflow: 0, links: 2, icons: 1 }))
}

test('tracks delays, drills into overloads and restores a customized view', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'))
  await page.goto('/my-views')
  await expect(page.getByRole('table', { name: '遅れ・要確認' })).toContainText(
    '遅延',
  )
  await expectProcessTables(page, 1440)
  const processes = page.getByRole('table', { name: '工程一覧' })
  const names = await processes.getByRole('row').allTextContents()
  const first = names.findIndex((name) => name.includes('調達・製作 作業 1-1'))
  expect(first).toBeGreaterThan(0)
  expect(names[first + 1]).toContain('調達・製作 作業 1-2')
  await expectProcessTables(page, 1280)
  await expectProcessTables(page, 1024)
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
  await page.goto('/my-views')
  await expect(
    page.getByRole('table', { name: 'Overdue & blocked' }),
  ).toBeVisible()
  await expectProcessTables(page, 1440)
  await expectProcessTables(page, 1280)
  await expectProcessTables(page, 1024)
  await page.goto('/my-views?view=balancing')
  await expect(
    page.getByRole('table', { name: 'Contributing processes' }),
  ).toBeVisible()
  await expect(page.locator('canvas').first()).toBeVisible()
  await expectPanels(page, 1440)
  await expectPanels(page, 1024)
})
