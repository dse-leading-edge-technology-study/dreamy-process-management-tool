import { expect, test } from '@playwright/test'

test('project navigation preserves the selected project and opens planning views', async ({
  page,
}) => {
  await page.goto('/projects')
  await expect(
    page.getByRole('heading', { name: '案件一覧', exact: true }),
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
    .getByRole('link', { name: 'WBS・簡易計画', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'WBS・簡易計画', exact: true }),
  ).toBeVisible()
  await projectNavigation
    .getByRole('link', { name: '工程一覧・ガント', exact: true })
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

test('project context, unique navigation and headings stay consistent on direct links and project switching', async ({
  page,
}) => {
  await page.goto('/projects/project-1/gantt')
  const breadcrumb = page.getByRole('navigation', { name: 'パンくず' })
  await expect(breadcrumb).toContainText('東工場 生産ライン更新')
  const navigation = page.getByRole('navigation', {
    name: '案件ナビゲーション',
  })
  await expect(
    navigation.getByRole('link', { name: '工程一覧・ガント', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  await expect(
    page.getByRole('link', { name: 'ガント', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: /案件を切り替え/ }).click()
  await page.getByRole('option', { name: '西工場 搬送設備増設' }).click()
  await expect(page).toHaveURL(/\/projects\/project-4\/gantt$/)
  await expect(breadcrumb).toContainText('西工場 搬送設備増設')
  const labels = await navigation.getByRole('link').allTextContents()
  for (const label of labels) {
    await navigation.getByRole('link', { name: label, exact: true }).click()
    await expect(
      page.getByRole('main').getByRole('heading', { level: 1 }),
    ).toHaveText(label)
    const duplicates = await page.locator('a[href]').evaluateAll((links) => {
      const hrefs = links
        .map((link) => link.getAttribute('href'))
        .filter((href) => href !== '#main-content')
      return hrefs.filter((href, index) => hrefs.indexOf(href) !== index)
    })
    expect(duplicates).toEqual([])
  }
  await page.getByRole('link', { name: '取込・出力', exact: true }).click()
  await expect(page).toHaveURL(/\/jobs\?projectId=project-4$/)
  await expect(breadcrumb).toContainText('西工場 搬送設備増設')
  const projectFilter = page
    .getByRole('main')
    .getByRole('button', { name: /案件/ })
  await expect(projectFilter).toContainText('西工場 搬送設備増設')
  await breadcrumb.getByRole('button', { name: /案件を切り替え/ }).click()
  await page.getByRole('option', { name: '東工場 生産ライン更新' }).click()
  await expect(page).toHaveURL(/\/jobs\?projectId=project-1$/)
  await expect(projectFilter).toContainText('東工場 生産ライン更新')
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
