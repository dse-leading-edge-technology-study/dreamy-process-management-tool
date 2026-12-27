import { expect, test } from '@playwright/test'
const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'

test('対応状態を横スクロールせずに確認し、10件の状態と担当を一括で変更できる', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/alerts')
  const table = page.getByRole('table', { name: '警告センター' })
  const rows = table.locator('tbody tr')
  await expect(rows.nth(9)).toBeAttached()
  const state = table.getByRole('columnheader', { name: /対応状態/ })
  await expect(state).toBeInViewport({ ratio: 0.99 })
  const intersect = await state.evaluate((header) => {
    const scroller = header.closest('[class*="tableScroll"]')!
    const actions = header.parentElement!.querySelector(
      'th[data-kind="actions"]',
    )!
    const box = header.getBoundingClientRect()
    return (
      scroller.scrollLeft === 0 &&
      box.right < actions.getBoundingClientRect().left &&
      box.left >= scroller.getBoundingClientRect().left
    )
  })
  expect(intersect).toBe(true)
  await expect(
    rows.first().getByText('未確認', { exact: true }),
  ).toBeInViewport({ ratio: 0.99 })
  await page.screenshot({ path: folder + 'alerts-initial.png' })
  for (let index = 0; index < 10; index++)
    await rows.nth(index).getByRole('checkbox').check()
  await page.getByRole('button', { name: '選択した10件を変更' }).click()
  const dialog = page.getByRole('dialog', { name: '警告10件の一括変更' })
  await dialog.getByRole('button', { name: /対応状態/ }).click()
  await page.getByRole('option', { name: '確認済み', exact: true }).click()
  await dialog.getByRole('combobox', { name: '対応担当者' }).fill('Work')
  await page.getByRole('option', { name: 'Workspace User' }).click()
  await page.screenshot({ path: folder + 'alerts-bulk.png' })
  await dialog.getByRole('button', { name: '保存' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(table.getByText('確認済み', { exact: true })).toHaveCount(10)
  await expect(table.locator('tbody input:checked')).toHaveCount(0)
  await page.getByRole('button', { name: '詳細条件' }).click()
  await page.getByRole('button', { name: /初期表示/ }).click()
  await page.getByRole('option', { name: '自分が担当' }).click()
  await expect(rows).toHaveCount(10)
  await page.reload()
  await expect(rows).toHaveCount(10)
  await expect(page.getByRole('button', { name: /対応状態/ })).toContainText(
    '自分が担当',
  )
  await rows.first().getByRole('button', { name: '状態を変更' }).click()
  const single = page.getByRole('dialog', { name: '状態を変更' })
  await expect(
    single.getByRole('combobox', { name: '対応担当者' }),
  ).toHaveValue('Workspace User')
  await single.getByLabel('対応期限').fill('2027-01-14')
  await single.getByLabel('対応メモ').fill('資材の手配を確認')
  await single.getByRole('button', { name: '保存' }).click()
  await expect(single).not.toBeVisible()
  await page.reload()
  await rows
    .filter({ hasText: '2027-01-14' })
    .getByRole('button', { name: '状態を変更' })
    .click()
  await expect(single.getByLabel('対応メモ')).toHaveValue('資材の手配を確認')
  await single.getByText('対応履歴（2件）').click()
  await expect(
    single.locator('li').filter({ hasText: '資材の手配を確認' }),
  ).toContainText('Workspace User')
  await page.screenshot({ path: folder + 'alerts-history.png' })
})

test('a one-row batch changes only the chosen assignee in English dark mode', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  await page.goto('/alerts')
  const table = page.getByRole('table', { name: 'Alert center' })
  const first = table.locator('tbody tr').first()
  await expect(
    first.getByText('Unacknowledged', { exact: true }),
  ).toBeInViewport({ ratio: 0.99 })
  await first.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Edit selected (1)' }).click()
  const modal = page.getByRole('dialog', { name: /Update 1 alert/ })
  await expect(
    modal.getByRole('button', { name: /Response status/ }),
  ).toContainText('Leave unchanged')
  await modal.getByRole('combobox', { name: 'Assignee' }).fill('Work')
  await page.getByRole('option', { name: 'Workspace User' }).click()
  await modal.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(modal).not.toBeVisible()
  await page.goto('/alerts?status=assigned-to-me')
  await expect(table.locator('tbody tr')).toHaveCount(1)
  await expect(first.getByText('Unacknowledged', { exact: true })).toBeVisible()
  await expect(
    first.getByText('Workspace User', { exact: true }).first(),
  ).toBeInViewport()
  await page.screenshot({ path: folder + 'alerts-english.png' })
})
