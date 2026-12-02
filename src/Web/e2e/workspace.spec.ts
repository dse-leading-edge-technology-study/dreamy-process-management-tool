import { expect, test } from '@playwright/test'
import { join } from 'node:path'

test('gantt names fit inside or outside bars and task pane width survives reload', async ({
  page,
}) => {
  await page.goto('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
  const timeline = page.getByRole('region', { name: 'ガント', exact: true })
  await expect(timeline.locator('[data-outside]').first()).toBeVisible({
    timeout: 20000,
  })
  await page.setViewportSize({ width: 1440, height: 700 })
  const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const screenshotFolder = join(
    'screenshots',
    `${timestamp.slice(0, 8)}-${timestamp.slice(8)}-gantt-labels`,
  )
  for (const [scale, name] of [
    ['day', '日'],
    ['week', '週'],
    ['month', '月'],
  ]) {
    await page.getByLabel('尺度', { exact: true }).click()
    await page.getByRole('option', { name, exact: true }).click()
    await expect
      .poll(async () =>
        timeline.locator('[data-outside]').evaluateAll((labels) =>
          labels.every((label) => {
            const text = label.getBoundingClientRect()
            const bar = label.closest('[data-status]')!.getBoundingClientRect()
            return (
              label.clientWidth >= label.scrollWidth &&
              (label.getAttribute('data-outside') === 'true'
                ? text.left >= bar.right
                : text.left >= bar.left && text.right <= bar.right + 1)
            )
          }),
        ),
      )
      .toBe(true)
    const names = await timeline.locator('[data-outside]').allTextContents()
    expect(
      names.every((name) => !name.includes('PJ-') && !name.includes('%')),
    ).toBe(true)
    await page.screenshot({
      path: join(screenshotFolder, `01-${scale}.png`),
    })
  }
  expect(
    await timeline.locator('[data-outside="true"]').count(),
  ).toBeGreaterThan(0)
  const separator = timeline.getByRole('separator')
  const width = Number(await separator.getAttribute('aria-valuenow'))
  const box = (await separator.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2)
  await page.mouse.up()
  await expect(separator).toHaveAttribute('aria-valuenow', String(width + 120))
  // Reload only after the width preference has been saved.
  await expect(separator).not.toHaveAttribute('aria-disabled', 'true')
  await page.screenshot({
    path: join(screenshotFolder, '02-resized.png'),
  })
  await page.reload()
  await expect(timeline.getByRole('separator')).toHaveAttribute(
    'aria-valuenow',
    String(width + 120),
  )
  await page.screenshot({
    path: join(screenshotFolder, '03-reloaded.png'),
  })
  const overlaps = await timeline
    .locator('[data-has-milestones="true"]')
    .evaluateAll((rows) =>
      rows.some((row) => {
        const bar = row.querySelector('[data-status]')?.getBoundingClientRect()
        return (
          bar &&
          [...row.querySelectorAll('[role="img"]')].some((milestone) => {
            const point = milestone.getBoundingClientRect()
            return point.top < bar.bottom && point.bottom > bar.top
          })
        )
      }),
    )
  expect(overlaps).toBe(false)
  await timeline.locator('summary').click()
  await timeline.getByRole('checkbox', { name: '担当者', exact: true }).check()
  await expect(
    timeline.getByRole('checkbox', { name: '担当者', exact: true }),
  ).toBeEnabled()
  await page.reload()
  await expect(timeline.getByText('担当者', { exact: true })).toBeVisible()
  await expect(timeline.getByRole('separator')).toHaveAttribute(
    'aria-valuenow',
    String(width + 120),
  )
  await page.screenshot({
    path: join(screenshotFolder, '04-columns-reloaded.png'),
  })
  const nameFits = await timeline
    .locator('[class*="labelColumns"] > span > button')
    .first()
    .evaluate((button) => {
      button.textContent = '長い工程名'.repeat(40)
      const cell = button.parentElement!.getBoundingClientRect()
      const name = button.getBoundingClientRect()
      return (
        name.right <= cell.right + 0.5 &&
        getComputedStyle(button).textOverflow === 'ellipsis'
      )
    })
  expect(nameFits).toBe(true)
})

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
