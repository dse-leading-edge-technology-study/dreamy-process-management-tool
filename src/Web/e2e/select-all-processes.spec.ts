import { expect, test } from '@playwright/test'

test('60件を選択後に186件すべてを一括変更と日程変更の対象にできる', async ({
  page,
}) => {
  test.setTimeout(150000)
  await page.setViewportSize({ width: 1440, height: 840 })
  await page.goto('/projects/project-4/processes')
  await expect(page.getByText(/186件中 60件を表示/)).toBeVisible({
    timeout: 15000,
  })
  await page.getByRole('checkbox', { name: 'すべて選択', exact: true }).check()
  await expect(page.getByText('60件選択', { exact: true })).toBeVisible()
  const all = page.getByRole('button', { name: '条件に合う186件すべてを選択' })
  await expect(all).toBeVisible()
  const path =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.screenshot({ path: path + 'select-matches.png' })
  await all.click()
  await expect(page.getByText('186件選択', { exact: true })).toBeVisible({
    timeout: 30000,
  })
  await expect(page.getByText(/186件中 186件を表示/)).toBeVisible()
  await page.getByRole('button', { name: '一括変更', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '変更プレビュー・申請' })
  await expect(dialog.locator('li')).toHaveCount(186)
  await expect(dialog.getByRole('button', { name: /変更項目/ })).toBeVisible()
  await expect(
    dialog.getByRole('spinbutton', { name: '移動日数' }),
  ).toHaveCount(0)
  await page.screenshot({ path: path + 'bulk-matches.png' })
  await dialog.getByRole('button', { name: /変更項目/ }).click()
  await page.getByRole('option', { name: 'バー色' }).click()
  await dialog.locator('input[type=color]').fill('#2a56be')
  await dialog.getByRole('checkbox', { name: '依存工程を追随' }).uncheck()
  await dialog.getByRole('checkbox', { name: '親日程を自動集約' }).uncheck()
  await dialog
    .getByRole('textbox', { name: /変更理由/ })
    .fill('全件の表示色を確認')
  await dialog.getByRole('button', { name: '再プレビュー' }).click()
  const differences = dialog.getByRole('heading', { name: /変更前後/ })
  await expect(differences).toBeVisible({ timeout: 30000 })
  const changed = Number((await differences.innerText()).match(/\d+/)?.[0])
  const excluded = await dialog.locator('ul').last().locator('li').count()
  expect(changed).toBeGreaterThan(0)
  expect(changed + excluded).toBe(186)
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('button', { name: '破棄', exact: true }).click()
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.getByRole('button', { name: '日程変更案', exact: true }).click()
  await expect(
    dialog.getByRole('spinbutton', { name: '移動日数' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '選択を解除' }).click()
  await expect(page.getByText('0件選択', { exact: true })).toBeVisible()
  await page.goto(
    '/projects/project-4/processes?q=' + encodeURIComponent('作業 2-1'),
  )
  await expect(page.getByText(/6件中 6件を表示/)).toBeVisible()
  await page.getByRole('checkbox', { name: 'すべて選択', exact: true }).check()
  await expect(page.getByText('6件選択', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /条件に合う/ })).toHaveCount(0)
})

test('一部の工程を選択しても表示メニューから表示モードを切り替えられる', async ({
  page,
}) => {
  await page.goto('/projects/project-1/processes')
  await page.getByRole('checkbox', { name: /引渡しを選択$/ }).check()
  const menu = page.locator('summary', { hasText: /^表示$/ })
  for (const [width, mode] of [
    [1440, '左右分割'],
    [1024, '上下分割'],
  ] as const) {
    await page.setViewportSize({ width, height: 768 })
    await expect(
      page.getByRole('button', { name: /条件に合う5件すべてを選択/ }),
    ).toBeVisible()
    await menu.click()
    const option = page.getByRole('button', { name: mode, exact: true })
    await expect(option).toBeVisible()
    await page.screenshot({
      path:
        '../../screenshots/' +
        new Date().toISOString().slice(0, 10) +
        '/selected-view-' +
        width +
        '.png',
    })
    await option.click({ timeout: 5000 })
    await expect(option).toBeHidden()
    await expect(page.getByText('1件選択', { exact: true })).toBeVisible()
    await menu.click()
    await expect(option).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(option).toBeHidden()
  }
})
