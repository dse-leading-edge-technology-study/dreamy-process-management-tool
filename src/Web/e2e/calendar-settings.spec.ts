import { expect, test, type Locator } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'

async function checkMonth(month: Locator, firstColumn: number) {
  const days = month.getByRole('button')
  await expect(days).toHaveCount(31)
  const { columns, first, overflow } = await month.evaluate((group) => {
    const buttons = Array.from(group.querySelectorAll('button'))
    const lefts = buttons.map((button) =>
      Math.round(button.getBoundingClientRect().left),
    )
    const columns = [...new Set(lefts)].sort((a, b) => a - b)
    return {
      columns: columns.length,
      first: columns.indexOf(lefts[0]),
      overflow:
        group.scrollWidth > group.clientWidth ||
        buttons.some((button) => button.scrollWidth > button.clientWidth),
    }
  })
  expect(columns).toBe(7)
  expect(first).toBe(firstColumn)
  expect(overflow).toBe(false)
}

test('年末年始をまとめて休日にし、祝日を確認して取り込む', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.clock.setFixedTime(new Date('2026-12-01T04:00:00Z'))
  await page.goto('/admin?kind=calendar')
  const calendar = page.getByRole('button', {
    name: '標準カレンダー',
    exact: true,
  })
  await calendar.click()
  const editor = page.getByRole('dialog', { name: '編集', exact: true })
  const range = editor.getByRole('button', { name: '期間を指定' })
  await range.click()
  const edit = page.getByRole('dialog', { name: '稼働日・休日・休暇の設定' })
  await edit.getByLabel('開始日').fill('2026-12-29')
  await edit.getByLabel('終了日').fill('2027-01-03')
  await edit.getByLabel('休日名').fill('年末年始')
  await edit.getByRole('button', { name: '6日間に適用' }).click()
  await expect(range).toBeFocused()
  await checkMonth(editor.getByRole('group', { name: '2026年12月' }), 1)
  await expect(
    editor.getByRole('button', { name: /2026-12-.*年末年始/ }),
  ).toHaveCount(3)
  await page.screenshot({ path: folder + 'calendar-december.png' })
  await editor.getByRole('button', { name: '次の月' }).click()
  await expect(
    editor.getByRole('button', { name: /2027-01-.*年末年始/ }),
  ).toHaveCount(3)
  const open = editor.getByRole('button', { name: '祝日の取り込み' })
  await open.click()
  const preview = page.getByRole('dialog', { name: '祝日の取り込み' })
  await preview.getByLabel('対象年').selectOption('2026')
  await expect(preview.getByRole('listitem')).toHaveCount(18)
  await preview.getByLabel('対象年').selectOption('2027')
  await expect(preview.getByRole('listitem')).toHaveCount(17)
  await expect(preview.getByText('振替休日')).toBeVisible()
  await page.screenshot({ path: folder + 'calendar-import.png' })
  await preview.getByRole('button', { name: '16日を取り込む' }).click()
  await expect(
    editor.getByRole('button', { name: /2027-01-01.*年末年始/ }),
  ).toBeVisible()
  await expect(
    editor.getByRole('button', { name: /2027-01-11.*成人の日/ }),
  ).toBeVisible()
  await editor.getByLabel('日本の祝日の扱い').selectOption('skip')
  await expect(open).toBeDisabled()
  await editor.getByRole('button', { name: '下書き保存' }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
  await page.reload()
  await calendar.click()
  await expect(open).toBeDisabled()
  await editor.getByRole('button', { name: '次の月' }).click()
  await expect(
    editor.getByRole('button', { name: /2027-01-11.*成人の日/ }),
  ).toBeVisible()
})

test('English calendar uses the preferred week start, date format and dark theme', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.clock.setFixedTime(new Date('2027-01-05T04:00:00Z'))
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByLabel('日付形式', { exact: true }).selectOption('dd/MM/yyyy')
  await page.getByLabel('週開始', { exact: true }).selectOption('0')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  await page.goto('/admin?kind=calendar')
  await page
    .getByRole('button', { name: 'Standard calendar', exact: true })
    .click()
  const editor = page.getByRole('dialog', { name: 'Edit', exact: true })
  const grid = editor.getByRole('group', { name: 'January 2027' })
  await checkMonth(grid, 5)
  const day = grid.getByRole('button', { name: /05\/01\/2027/ })
  await day.press('ArrowDown')
  await expect(grid.getByRole('button', { name: /12\/01\/2027/ })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(day).toBeFocused()
  await day.press('Enter')
  const edit = page.getByRole('dialog', {
    name: 'Working days, holidays and leave',
  })
  await expect(edit.getByLabel('Start date')).toHaveValue('05/01/2027')
  await page.keyboard.press('Escape')
  await expect(day).toBeFocused()
  await day.click()
  await edit
    .getByLabel('Holiday name')
    .fill('Long company holiday for all departments')
  await edit.getByRole('button', { name: 'Apply (1)' }).click()
  await editor.getByRole('button', { name: 'Import holidays' }).click()
  await page.getByRole('button', { name: 'Import (17)' }).click()
  await expect(
    grid.getByRole('button', { name: /01\/01\/2027.*New Year's Day/ }),
  ).toBeVisible()
  await checkMonth(grid, 5)
  await grid.scrollIntoViewIfNeeded()
  await page.screenshot({ path: folder + 'calendar-english.png' })
})
