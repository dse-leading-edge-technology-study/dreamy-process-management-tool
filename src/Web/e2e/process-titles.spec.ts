import { expect as baseExpect, test } from '@playwright/test'

test.setTimeout(90000)
const expect = baseExpect.configure({ timeout: 15000 })
const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'

test('keeps task names readable and both row actions accessible in split view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto(
    '/projects/project-4/processes?mode=horizontal&from=2026-10-01&to=2026-11-10',
  )
  const name = '基本設計 作業 1-1'
  const list = page.getByRole('region', { name: '工程一覧のみ', exact: true })
  const task = list.getByRole('button', { name, exact: true })
  await expect(task).toBeVisible()
  await expect(page).toHaveTitle(
    '工程一覧・ガント - 西工場 搬送設備増設 | Process Workspace',
  )
  expect(
    await task
      .locator('span')
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBe(0)
  const menu = list.getByRole('button', {
    name: name + 'のその他の操作',
    exact: true,
  })
  await menu.press('Enter')
  const detail = page.getByRole('button', { name: '工程詳細', exact: true })
  await expect(detail).toBeFocused()
  await expect(list.locator('div:has(> table)')).toHaveJSProperty(
    'scrollLeft',
    0,
  )
  await page.screenshot({ path: folder + 'split-actions.png' })
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await menu.press('Enter')
  await detail.click()
  await expect(page.getByRole('dialog')).toContainText(name)
  await expect(page).toHaveTitle(
    `工程詳細 - ${name} - 西工場 搬送設備増設 | Process Workspace`,
  )
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await expect(page).toHaveTitle(
    '工程一覧・ガント - 西工場 搬送設備増設 | Process Workspace',
  )
  await menu.press('Enter')
  await expect(detail).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(
    page.getByRole('button', { name: '行内編集', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('textbox', { name: '工程名', exact: true }),
  ).toHaveValue(name)
  await task.click()
  await expect(
    page.getByRole('complementary', { name: '工程詳細' }),
  ).toContainText(name)
  await expect(page).toHaveTitle(
    `工程詳細 - ${name} - 西工場 搬送設備増設 | Process Workspace`,
  )
  await list
    .getByRole('button', { name: '基本設計 作業 1-2', exact: true })
    .click()
  await expect(page).toHaveTitle(
    '工程詳細 - 基本設計 作業 1-2 - 西工場 搬送設備増設 | Process Workspace',
  )
})

test('browser title follows the route, display mode, language and subject', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects')
  await expect(page).toHaveTitle('案件一覧 | Process Workspace')
  await page
    .getByRole('link', { name: '東工場 生産ライン更新', exact: true })
    .click()
  await expect(page).toHaveTitle(
    '概要 - 東工場 生産ライン更新 | Process Workspace',
  )
  await page.getByRole('link', { name: '工程一覧・ガント' }).click()
  await expect(page).toHaveTitle(
    '工程一覧 - 東工場 生産ライン更新 | Process Workspace',
  )
  await page.getByText('表示', { exact: true }).click()
  await page.getByRole('button', { name: 'ガントのみ', exact: true }).click()
  await expect(page).toHaveTitle(
    'ガント - 東工場 生産ライン更新 | Process Workspace',
  )
  await page.getByRole('link', { name: '警告センター' }).click()
  await expect(page).toHaveTitle('警告センター | Process Workspace')
  await page.goBack()
  await expect(page).toHaveTitle(
    'ガント - 東工場 生産ライン更新 | Process Workspace',
  )
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page).toHaveTitle('Settings | Process Workspace')
  await page.goto('/projects/project-2/processes/process-2-3')
  await expect(page).toHaveTitle(
    'Process details - Assembly - Logistics line installation | Process Workspace',
  )
  await page.goto(
    '/projects/project-4/processes?mode=horizontal&from=2026-10-01&to=2026-11-10',
  )
  await expect(page).toHaveTitle(
    'Processes & Gantt - West plant conveyor expansion | Process Workspace',
  )
  const list = page.getByRole('region', { name: 'Process list', exact: true })
  const menu = list.getByRole('button', { name: /More actions for / }).first()
  await menu.press('Enter')
  await expect(
    page.getByRole('button', { name: 'Process details', exact: true }),
  ).toBeFocused()
  await expect(list.locator('div:has(> table)')).toHaveJSProperty(
    'scrollLeft',
    0,
  )
  await page.screenshot({ path: folder + 'split-actions-en.png' })
})
