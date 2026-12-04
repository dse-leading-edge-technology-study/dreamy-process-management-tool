import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'

test('Gantt bars open details, editing and contextual workflows without checkboxes', async ({
  page,
}) => {
  const digits = new Date().toISOString().replace(/\D/g, '')
  const stamp = `${digits.slice(0, 8)}-${digits.slice(8, 14)}`
  const folder = path.resolve(
    process.cwd(),
    '..',
    '..',
    'screenshots',
    `${stamp}-gantt-actions`,
  )
  await mkdir(folder, { recursive: true })
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
  const bar = page.getByRole('button', { name: /PJ-2026-001-3.*:.*–/ })
  await expect(bar).toBeVisible()
  const toolbar = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: /^表示$/ }) })
    .locator('..')
  const box = await toolbar.boundingBox()
  expect(box!.height).toBeLessThanOrEqual(100)
  await page.screenshot({ path: path.join(folder, '01-compact-toolbar.png') })
  await bar.click()
  const panel = page.getByRole('complementary', { name: '工程詳細' })
  await expect(panel).toContainText('組立')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.screenshot({ path: path.join(folder, '02-direct-details.png') })
  await panel.getByRole('button', { name: '閉じる', exact: true }).click()
  await expect(bar).toBeFocused()
  await bar.click()
  await expect(panel).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(panel).not.toBeVisible()
  await expect(bar).toBeFocused()
  await bar.dblclick()
  const editor = page.getByRole('dialog', { name: '工程の編集', exact: true })
  await expect(editor).toBeVisible()
  await page.screenshot({ path: path.join(folder, '03-double-click-edit.png') })
  await editor
    .getByRole('button', { name: '閉じる', exact: true })
    .first()
    .click()
  await panel.getByRole('button', { name: '閉じる', exact: true }).click()
  for (const [action, title] of [
    ['複製', '複製する範囲'],
    ['削除', '工程を削除しますか？'],
    ['依存関係の追加', '変更プレビュー・申請'],
    ['日程変更案', '変更プレビュー・申請'],
  ]) {
    await bar.click({ button: 'right' })
    await page.getByRole('menuitem', { name: action, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    await expect(dialog).toBeVisible()
    if (action === '依存関係の追加')
      await expect(
        dialog.getByRole('button', { name: /先行工程 1/ }),
      ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    if (await panel.isVisible())
      await panel.getByRole('button', { name: '閉じる', exact: true }).click()
  }
  await page.screenshot({ path: path.join(folder, '04-context-workflows.png') })
})

test('a late Gantt bar remains clickable as details open during a double-click', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-1/gantt?from=2026-10-24&to=2026-11-30')
  await page.getByRole('button', { name: /表示単位/ }).click()
  await page.getByRole('option', { name: '日', exact: true }).click()
  const bar = page.getByRole('button', { name: /PJ-2026-001-3.*:.*–/ })
  await expect(bar).toBeInViewport()
  const box = (await bar.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  expect(x).toBeGreaterThan(896)
  expect(x).toBeLessThan(1416)
  expect(y).toBeGreaterThan(130)
  await page.mouse.dblclick(x, y)
  await expect(
    page.getByRole('dialog', { name: '工程の編集', exact: true }),
  ).toBeVisible()
})

test('a process row remains clickable as details open during a double-click', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await page.getByRole('button', { name: '工程一覧のみ', exact: true }).click()
  const cell = page
    .getByRole('row', { name: /PJ-2026-001-3/ })
    .getByRole('cell', { name: '2026-11-13', exact: true })
  await expect(cell).toBeInViewport()
  const box = (await cell.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  expect(x).toBeGreaterThan(896)
  expect(x).toBeLessThan(1416)
  expect(y).toBeGreaterThan(130)
  await page.mouse.dblclick(x, y)
  await expect(
    page.getByRole('dialog', { name: '工程の編集', exact: true }),
  ).toBeVisible()
})

test('View options are mode-aware and preserve the Gantt period', async ({
  page,
}) => {
  await page.goto('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
  const viewMenu = page.locator('summary', { hasText: /^表示$/ })
  await viewMenu.click()
  await expect(page.getByRole('checkbox', { name: '休日圧縮' })).toBeVisible()
  await page.getByRole('button', { name: '工程一覧のみ', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '本日へ', exact: true }),
  ).toHaveCount(0)
  // Choosing a mode closes the view menu, so reopen it to inspect its options.
  await viewMenu.click()
  await expect(
    page.getByRole('button', { name: '表示列', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('textbox', { name: '表示開始日' })).toHaveCount(0)
  await page.getByRole('button', { name: 'ガントのみ', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '本日へ', exact: true }),
  ).toBeVisible()
  await viewMenu.click()
  await expect(page.getByRole('textbox', { name: '表示開始日' })).toHaveValue(
    '2026-11-01',
  )
  await expect(
    page.getByRole('button', { name: '表示列', exact: true }),
  ).toHaveCount(0)
})
