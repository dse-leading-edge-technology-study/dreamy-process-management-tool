import { expect, test, type Page } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
test.setTimeout(60000)
test.use({ viewport: { width: 1440, height: 749 } })

async function switchTabs(page: Page) {
  const workspace = page.getByRole('link', {
    name: '工程一覧・ガント',
    exact: true,
  })
  await page.getByRole('link', { name: '概要', exact: true }).click()
  await expect(workspace).not.toHaveAttribute('aria-current', 'page')
  await workspace.click()
  await expect(workspace).toHaveAttribute('aria-current', 'page')
}

test('browser back restores a project search and clearing keeps its destination', async ({
  page,
}) => {
  await page.goto('/projects?target=processes')
  const search = page.getByLabel('案件名・案件番号', { exact: true })
  await search.fill('物流')
  const link = page.getByRole('link', { name: '物流ライン構築', exact: true })
  await link.click()
  await expect(page).toHaveURL(/\/processes$/)
  await page.goBack()
  await expect(search).toHaveValue('物流')
  await expect(page.locator('main tbody tr')).toHaveCount(1)
  await expect(link).toBeVisible()
  await page.screenshot({ path: folder + 'projects-back.png' })
  await page.getByRole('button', { name: '条件を解除' }).click()
  await expect(search).toHaveValue('')
  await expect(page).toHaveURL(/\/projects\?target=processes$/)
  await expect(link).toHaveAttribute('href', /\/processes$/)
  await expect(page.locator('main tbody tr')).toHaveCount(4)
})

test('project tabs remember applied process conditions but never reselect a batch', async ({
  page,
}) => {
  await page.goto('/projects/project-4/processes')
  await page.getByRole('button', { name: '検索・表示設定' }).click()
  await page
    .getByRole('dialog')
    .getByLabel('工程名', { exact: true })
    .fill('作業 2-1')
  await page.getByRole('button', { name: '適用', exact: true }).click()
  const names = page.locator('main td[data-kind="name"]')
  await expect(names).toHaveCount(6)
  const first = page.locator('main tbody').getByRole('checkbox').first()
  await first.check()
  await expect(first).toBeChecked()
  await switchTabs(page)
  await expect(names).toHaveCount(6)
  await expect(names.filter({ hasText: '作業 2-1' })).toHaveCount(6)
  await expect(first).not.toBeChecked()
  await page.screenshot({ path: folder + 'processes-return.png' })
  await page.getByRole('button', { name: '条件を解除' }).click()
  await expect(page).not.toHaveURL(/[?&]q=/)
  await switchTabs(page)
  await expect.poll(() => names.count()).toBeGreaterThan(6)
  await expect(page.getByRole('button', { name: '条件を解除' })).toHaveCount(0)
})

test('expanded rows and scroll position survive a round trip through the overview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/projects/project-4/processes')
  await page.getByText('表示', { exact: true }).click()
  await page.getByRole('button', { name: 'すべて展開', exact: true }).click()
  await page.keyboard.press('Escape')
  const list = page.getByRole('region', { name: '工程一覧のみ', exact: true })
  const scroller = list.locator('div:has(> table)').first()
  await expect(
    list.getByRole('button', { name: /を折畳$/ }).first(),
  ).toBeVisible()
  await scroller.evaluate((el) => {
    el.scrollTop = 240
  })
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(240)
  await switchTabs(page)
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(240)
  await expect(
    list.getByRole('button', { name: /を折畳$/ }).first(),
  ).toBeVisible()
})

test('split mode survives reload and another project, while the Gantt route stays explicit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects/project-4/processes?q=task+2-1')
  await page.getByText('View', { exact: true }).click()
  await page.getByRole('button', { name: 'Side by side', exact: true }).click()
  const gantt = page.getByRole('region', { name: 'Gantt only', exact: true })
  const list = page.getByRole('region', { name: 'Process list', exact: true })
  await expect(gantt).toBeVisible()
  await page.reload()
  await expect(gantt).toBeVisible()
  await expect(list.locator('tbody tr').first()).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Clear filters' }),
  ).toBeVisible()
  await page.screenshot({ path: folder + 'processes-reload-en.png' })
  await page.goto('/projects/project-1/processes')
  await expect(gantt).toBeVisible()
  await expect(list).toBeVisible()
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(
    0,
  )
  await page.goto('/projects/project-1/gantt')
  await expect(gantt).toBeVisible()
  await expect(list).toHaveCount(0)
})
