import { expect, test, type Page } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
test.setTimeout(60_000)

async function checkColumns(page: Page) {
  const table = page.getByRole('main').getByRole('table')
  await expect(table.getByRole('row')).toHaveCount(5)
  expect(
    await table.evaluate((element) => {
      const scroll = element.parentElement!
      const headers = [...element.querySelectorAll('th')]
      const right = headers.at(-1)!.getBoundingClientRect().left
      return (
        scroll.scrollWidth <= scroll.clientWidth + 1 &&
        headers
          .slice(0, -1)
          .every(
            (header) =>
              header.getBoundingClientRect().right <= right + 1 &&
              header.scrollWidth <= header.clientWidth + 1,
          )
      )
    }),
  ).toBe(true)
}

test('project delay and alert counts open the corresponding rows and preserve the owner filter on return', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.clock.setFixedTime(new Date('2026-11-18T02:00:00Z'))
  await page.goto('/projects')
  const row = page.getByRole('row').filter({ hasText: '東工場 生産ライン更新' })
  await expect(row.getByText('要確認')).toBeVisible()
  await expect(row.getByText('9 日')).toBeVisible()
  await expect(
    row.getByRole('link', { name: '2026-11-21 引渡し' }),
  ).toHaveAttribute('href', '/projects/project-1/wbs?selected=wbs-1-5')
  await checkColumns(page)
  await page.screenshot({ path: folder + 'project-risk.png' })
  const mine = page.getByRole('checkbox', { name: '自分が責任者' })
  await mine.click()
  await expect(page).toHaveURL(/owner=me/)
  await expect(mine).toBeChecked()
  const delays = row.getByRole('link', { name: /遅れ工程/ })
  await expect(delays).toHaveText('3')
  await delays.focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByText('遅れ工程（未完了）', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText(/3件中 3件を表示/)).toBeVisible()
  await expect(page.locator('main tbody tr')).toHaveCount(3)
  await page.screenshot({ path: folder + 'project-delays.png' })
  await page.getByRole('button', { name: '条件を解除' }).click()
  await expect(page.getByText(/5件中 5件を表示/)).toBeVisible()
  await page.goBack()
  await expect(mine).toBeChecked()
  const alerts = row.getByRole('link', { name: /未確認の警告/ })
  await expect(alerts).toHaveText('1')
  await alerts.click()
  await expect(page).toHaveURL(/\/alerts\?projectId=project-1&status=open/)
  await expect(page.locator('main tbody tr')).toHaveCount(1)
  await expect(
    page.getByRole('link', { name: 'PJ-2026-001-3 組立' }),
  ).toBeVisible()
})

test('project risk stays readable in English dark mode on a tablet', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.clock.setFixedTime(new Date('2026-11-18T02:00:00Z'))
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects')
  const row = page
    .getByRole('row')
    .filter({ hasText: 'East plant production line renewal' })
  await expect(row.getByRole('img', { name: 'At risk' })).toBeVisible()
  await expect(
    row.getByRole('link', { name: /3 delayed processes/ }),
  ).toBeInViewport()
  await expect(
    row.getByRole('link', { name: '2026-11-21 Delivery' }),
  ).toBeInViewport()
  await checkColumns(page)
  await page.screenshot({ path: folder + 'project-risk-tablet.png' })
})
