import { expect, test } from '@playwright/test'

test('new WBS tasks keep unique numbers in the list and hierarchy after reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/projects/project-1/wbs')
  const names = ['制御盤の組立', '出荷前検査']
  const codes = []
  for (const name of names) {
    await page
      .getByRole('button', { name: 'タスクを追加', exact: true })
      .click()
    const editor = page.getByRole('dialog', { name: 'タスクを追加' })
    await editor.getByRole('textbox', { name: /タスク名/ }).fill(name)
    await editor.getByRole('button', { name: 'タスクを保存' }).click()
    await expect(editor).toBeHidden()
    const row = page
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name, exact: true }) })
    const code = row.getByRole('button')
    await expect(code).toHaveText(/^\d+$/)
    codes.push(await code.innerText())
  }
  expect(new Set(codes).size).toBe(2)
  await page.reload()
  for (const [index, name] of names.entries()) {
    await expect(
      page.getByRole('checkbox', { name: `${codes[index]} ${name}を選択` }),
    ).toBeVisible()
  }
  await page.getByRole('button', { name: '階層・採番を確認' }).click()
  const hierarchy = page.getByRole('dialog', { name: '階層・採番を確認' })
  for (const [index, name] of names.entries()) {
    await expect(
      hierarchy
        .getByRole('row')
        .filter({ hasText: name })
        .getByRole('cell')
        .first(),
    ).toHaveText(codes[index])
  }
})

for (const width of [1024, 1440]) {
  test(`compares related processes and opens the selected manual task at ${width}px`, async ({
    page,
  }) => {
    const en = width === 1024
    await page.setViewportSize({ width, height: en ? 768 : 749 })
    if (en) {
      await page.goto('/settings')
      await page.getByLabel('言語', { exact: true }).selectOption('en')
      await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
      await page.getByRole('button', { name: '保存', exact: true }).click()
      await expect(
        page.getByRole('heading', { name: 'Settings' }),
      ).toBeVisible()
    }
    await page.goto('/projects/project-1/wbs')
    const checkbox = page.getByRole('checkbox', {
      name: en ? 'Select 3 Assembly' : '3 組立を選択',
    })
    await checkbox.check()
    const progress = page
      .getByRole('row')
      .filter({ has: checkbox })
      .getByText(en ? 'Manual' : '手動', { exact: true })
    await expect(progress).toBeVisible()
    expect(
      await progress.evaluate((node) => {
        const cell = node.closest('td')!
        return cell.scrollWidth <= cell.clientWidth + 1
      }),
    ).toBe(true)
    const relatedLabel = en ? 'Related processes' : '関連工程'
    const editLabel = en ? 'Edit task' : 'タスクを編集'
    await page.getByRole('button', { name: relatedLabel, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: relatedLabel })
    await expect(
      dialog.getByRole('columnheader', {
        name: en ? 'Process number' : '工程番号',
      }),
    ).toBeVisible()
    const row = dialog.getByRole('row').filter({ hasText: 'PJ-2026-001-3' })
    await expect(row).toContainText(en ? 'Not started' : '未着手')
    await expect(row).toContainText('0.0%')
    expect(
      await dialog
        .locator('table')
        .evaluate(
          (table) => table.scrollWidth <= table.parentElement!.clientWidth + 1,
        ),
    ).toBe(true)
    await dialog.getByRole('button', { name: editLabel, exact: true }).click()
    const editor = page.getByRole('dialog', { name: editLabel })
    await expect(
      editor.getByRole('textbox', { name: en ? /Task name/ : /タスク名/ }),
    ).toHaveValue('組立')
    await page.keyboard.press('Escape')
    await expect(checkbox).toBeChecked()
  })
}
