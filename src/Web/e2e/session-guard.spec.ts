import { expect, test } from '@playwright/test'

const path = '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
test.beforeEach(async ({ page }) => {
  test.setTimeout(70000)
  page.setDefaultTimeout(12000)
  await page.setViewportSize({ width: 1440, height: 840 })
})

test('未保存の設定はメニューとブラウザーの戻るで確認し、変更がなければ確認しない', async ({
  page,
}) => {
  await page.goto('/projects')
  const settings = page.getByRole('link', { name: '個人設定', exact: true })
  await settings.click()
  const week = page.getByLabel('週開始', { exact: true })
  await expect(week).toHaveValue('1')
  await week.selectOption('0')
  const resources = page.getByRole('link', { name: '資源', exact: true })
  await resources.click()
  const confirmation = page.getByRole('dialog', {
    name: '変更を破棄しますか？',
  })
  await expect(confirmation).toBeVisible()
  await page.screenshot({ path: path + 'unsaved-settings.png' })
  await confirmation.getByRole('button', { name: '編集を続ける' }).click()
  await expect(week).toHaveValue('0')
  await page.goBack()
  await expect(confirmation).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(week).toHaveValue('0')
  await page.goBack()
  await confirmation.getByRole('button', { name: '破棄', exact: true }).click()
  await expect(page).toHaveURL(/\/projects$/)
  await settings.click()
  await expect(week).toHaveValue('1')
  await week.selectOption('0')
  await week.selectOption('1')
  await resources.click()
  await expect(page).toHaveURL(/\/resources$/)
  await settings.click()
  await week.selectOption('0')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(
    page.getByRole('button', { name: '保存', exact: true }),
  ).toBeDisabled()
  await resources.click()
  await expect(page).toHaveURL(/\/resources$/)
  await settings.click()
  await expect(week).toHaveValue('0')
  await week.selectOption('1')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await confirmation.getByRole('button', { name: '破棄', exact: true }).click()
  await expect(page).toHaveURL(/\/projects$/)
})

test('設定を保ったままサインアウトを中止でき、実行すると別タブもサインインに戻る', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  await other.goto('/projects/project-4/processes?q=工程')
  await expect(other.getByRole('button', { name: '新規工程' })).toBeVisible({
    timeout: 15000,
  })
  await page.goto('/settings')
  await page.setViewportSize({ width: 1024, height: 768 })
  const week = page.getByLabel('週開始', { exact: true })
  await week.selectOption('0')
  const account = page.getByRole('button', {
    name: 'Workspace User',
    exact: true,
  })
  await account.click()
  const signOut = page.getByRole('button', {
    name: 'サインアウト',
    exact: true,
  })
  await expect(signOut).toBeVisible()
  await expect(page.getByText(/システム管理者/)).toBeVisible()
  await page.screenshot({ path: path + 'account-menu.png' })
  await page.keyboard.press('ArrowDown')
  await expect(signOut).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '編集を続ける' }).click()
  await expect(week).toHaveValue('0')
  await account.click()
  await signOut.click()
  await page.getByRole('button', { name: '破棄', exact: true }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(other).toHaveURL(/\/sign-in$/)
  await expect(other.getByRole('button', { name: '新規工程' })).toHaveCount(0)
  await other.goto('/projects/project-4/processes')
  await expect(other).toHaveURL(/\/sign-in$/)
  await page.screenshot({ path: path + 'signed-out.png' })
  await page.getByRole('button', { name: '組織アカウントでサインイン' }).click()
  await expect(page).toHaveURL(/\/projects$/)
  await account.click()
  await page.getByRole('button', { name: '個人設定', exact: true }).click()
  await expect(week).toHaveValue('1')
  await account.click()
  await signOut.click()
  await expect(page).toHaveURL(/\/sign-in$/)
})

for (const [name, route, action, field] of [
  ['工程', '/projects/project-1/processes', /^新規工程$/, /^工程名/],
  ['案件', '/projects', /東工場.*の基本情報を編集/, /^案件名/],
  ['WBS', '/projects/project-1/wbs', /^タスクを追加$/, /タスク名/],
  ['マスタ', '/admin', /^新規作成$/, /日本語名称/],
] as const) {
  test(name + 'の編集中だけブラウザーの終了確認を出す', async ({ page }) => {
    await page.goto(route)
    await page.getByRole('button', { name: action }).click()
    const input = page
      .getByRole('dialog')
      .getByRole('textbox', { name: field })
      .first()
    await expect(input).toBeVisible()
    const canLeave = () =>
      page.evaluate(() =>
        window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
      )
    expect(await canLeave()).toBe(true)
    await input.fill('編集中の下書き')
    expect(await canLeave()).toBe(false)
    const prompt = page.waitForEvent('dialog')
    await page.close({ runBeforeUnload: true })
    const warning = await prompt
    expect(warning.type()).toBe('beforeunload')
    await warning.dismiss()
    await expect(input).toHaveValue('編集中の下書き')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '破棄', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await canLeave()).toBe(true)
  })
}

test('英語のダークテーマで再読み込みの中止後も下書きとメニューを使える', async ({
  page,
}) => {
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const week = page.getByLabel('Week starts on', { exact: true })
  await week.selectOption('0')
  const prompt = page.waitForEvent('dialog')
  const reload = page.reload().catch(() => null)
  const warning = await prompt
  expect(warning.type()).toBe('beforeunload')
  await warning.dismiss()
  await reload
  await expect(week).toHaveValue('0')
  const account = page.getByRole('button', { name: 'Workspace User' })
  await account.click()
  await expect(page.getByText(/System administrator/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  await page.screenshot({ path: path + 'account-dark.png' })
  await page.keyboard.press('Escape')
  await expect(account).toBeFocused()
  await page.getByRole('link', { name: 'Resources', exact: true }).click()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(week).toHaveValue('0')
})

test('工程の新規登録を破棄するときは一度だけ確認し、登録前は編集を続けられる', async ({
  page,
}) => {
  await page.goto('/projects/project-1/processes/new')
  const editor = page.getByRole('dialog', { name: '工程の登録' })
  const name = editor.getByLabel('工程名')
  await name.fill('破棄する工程')
  await page.keyboard.press('Escape')
  const confirm = page.getByRole('dialog', { name: '変更を破棄しますか？' })
  await confirm.getByRole('button', { name: '編集を続ける' }).click()
  await expect(name).toHaveValue('破棄する工程')
  await expect(name).toBeFocused()
  await page.keyboard.press('Escape')
  await confirm.getByRole('button', { name: '破棄', exact: true }).click()
  await expect(page).toHaveURL(/\/projects\/project-1\/processes$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('破棄する工程')).toHaveCount(0)
})
