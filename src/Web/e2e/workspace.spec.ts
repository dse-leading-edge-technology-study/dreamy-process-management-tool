import { expect, test } from '@playwright/test'

test('project navigation preserves the selected project and opens planning views', async ({
  page,
}) => {
  await page.goto('/projects')
  await expect(
    page.getByRole('heading', { name: 'プロジェクト', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('link', { name: '東工場 生産ライン更新' })
    .first()
    .click()
  await expect(page).toHaveURL(/\/projects\/[^/]+$/)
  const projectNavigation = page.getByRole('navigation', {
    name: '案件ナビゲーション',
  })
  await projectNavigation
    .getByRole('link', { name: 'WBS', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'WBS・簡易計画', exact: true }),
  ).toBeVisible()
  await projectNavigation
    .getByRole('link', { name: '工程一覧', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: '工程一覧・ガント' }),
  ).toBeVisible()
})

test('language and theme settings survive a reload', async ({ page }) => {
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('product screens do not contain implementation or demo explanations', async ({
  page,
}) => {
  for (const route of [
    '/projects',
    '/my-work',
    '/alerts',
    '/jobs',
    '/approvals',
    '/settings',
  ]) {
    await page.goto(route)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText(
      /デモデータ|ダミーデータ|基本設計|設計書|合意事項|スタブ|demo data|dummy data/i,
    )
  }
})
