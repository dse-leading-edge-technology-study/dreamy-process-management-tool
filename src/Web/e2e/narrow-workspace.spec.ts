import { expect, test, type Locator } from '@playwright/test'

// Being in the viewport is insufficient when a sticky header, column or
// dialog footer can cover the control.
async function expectExposed(control: Locator) {
  await expect
    .poll(() =>
      control.evaluate((element) => {
        const box = element.getBoundingClientRect()
        return element.contains(
          document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          ),
        )
      }),
    )
    .toBe(true)
}

test('keeps current and keyboard-focused project tabs in the strip in English', async ({
  page,
}) => {
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects/project-1/versions')
  const active = page.locator('nav [aria-current=page]:not(aside *)')
  await expect(active).toHaveText('Versions')
  for (const width of [390, 320, 901, 1024]) {
    await page.setViewportSize({ width, height: 768 })
    await expect(active).toBeInViewport({ ratio: 0.98 })
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      )
      .toBe(0)
  }
  await page.setViewportSize({ width: 320, height: 568 })
  await active.focus()
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Shift+Tab')
    await expectExposed(page.locator('nav a:focus'))
  }
  await page.setViewportSize({ width: 1440, height: 749 })
  await expect(active).toBeInViewport({ ratio: 0.98 })
  await page.setViewportSize({ width: 320, height: 568 })
  await expectExposed(page.locator('nav a:focus'))
  await page.keyboard.press('Shift+Tab')
  await expect(active).toBeInViewport({ ratio: 0.98 })
  await page.keyboard.press('Tab')
  await expectExposed(page.locator('nav a:focus'))
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/projects\/project-1$/)
})

test('keeps project recovery and the page reachable after a failed lookup', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 360 })
  await page.goto('/projects/unavailable-test/versions')
  const breadcrumb = page.getByRole('navigation', { name: 'パンくず' })
  const list = breadcrumb.getByRole('link', { name: '案件一覧' })
  const retry = page
    .getByRole('alert')
    .filter({ hasText: '案件名を取得できませんでした' })
    .getByRole('button', { name: '再試行' })
  await expect(retry).toBeVisible()
  for (const [width, height] of [
    [1024, 768],
    [320, 568],
    [640, 360],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expectExposed(retry)
    await expectExposed(list)
    await expect
      .poll(() =>
        page.getByRole('main').evaluate((element) => {
          const box = element.getBoundingClientRect()
          return Math.min(innerHeight, box.bottom) - box.top
        }),
      )
      .toBeGreaterThanOrEqual(160)
  }
  await retry.focus()
  await page.keyboard.press('Enter')
  await expect(breadcrumb).toContainText('読み込み中')
  await expect(retry).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(list).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.getByRole('searchbox')).toBeVisible()
})

test.describe('touch navigation', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } })

  test('reveals the project name and keeps version metadata readable and editable', async ({
    page,
  }) => {
    await page.goto('/projects/project-1/versions')
    const name = page.locator('nav strong', {
      hasText: '東工場 生産ライン更新',
    })
    await expect(name).toBeVisible()
    expect(
      await name.evaluate((element) => element.clientWidth),
    ).toBeGreaterThanOrEqual(56)
    await name.tap()
    await expect(page.locator('[class*="textTooltip"]')).toHaveText(
      '東工場 生産ライン更新',
    )
    const row = page.getByRole('row').filter({ hasText: '初期計画' }).first()
    for (const text of ['初期計画', '初期登録']) {
      const cell = row.getByRole('cell', { name: text, exact: true })
      expect(
        await cell.evaluate((element) => {
          const content = document.createRange()
          content.selectNodeContents(element)
          return content.getClientRects().length
        }),
      ).toBe(1)
    }
    await row.getByRole('button', { name: '版情報を編集' }).tap()
    const dialog = page.getByRole('dialog', { name: '版情報を編集' })
    await expect(dialog.getByLabel(/^版名/)).toHaveValue('初期計画')
    await dialog.getByRole('button', { name: '閉じる' }).tap()
    await expect(dialog).toBeHidden()
  })
})

test('scrolls process dates clear of pinned cells and restores pins when the pane grows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/projects/project-1/processes')
  const table = page.locator('main [class*="tableScroll"]').first()
  const date = table.getByRole('columnheader', {
    name: '予定完了日',
    exact: true,
  })
  await expect(date).toBeVisible()
  await table.hover()
  await page.mouse.wheel(1200, 0)
  await expectExposed(date)
  const detail = table.locator('tbody td[data-kind="actions"] button').first()
  await expectExposed(detail)
  await page.setViewportSize({ width: 1440, height: 749 })
  await expect(
    table.locator('tbody td[data-kind="name"]').first(),
  ).toHaveAttribute('data-pinned', 'true')
})

test('scrolls the timeline past wide labels and keeps display controls reachable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
  const timeline = page.getByRole('region', { name: 'ガント', exact: true })
  const bar = timeline
    .getByRole('button', { name: /調達.*: 2026-11-06/ })
    .first()
  await expect(bar).toBeVisible()
  await timeline.hover()
  await page.mouse.wheel(420, 0)
  await expectExposed(bar)
  await page.setViewportSize({ width: 844, height: 390 })
  const toggle = page.locator('summary', { hasText: /^表示$/ })
  await toggle.click()
  const panel = page.locator('details[open] [class*="viewOptions"]')
  await expect(panel).toBeInViewport({ ratio: 0.99 })
  await panel.getByLabel('表示完了日').focus()
  await expectExposed(panel.getByLabel('表示完了日'))
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
})

test('keeps every field above the footer while tabbing through process registration', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto('/projects/project-1/processes')
  await page.getByRole('button', { name: '新規工程', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '工程の登録' })
  const first = dialog.getByLabel(/^工程名/).first()
  await first.fill('工程の入力保持を確認')
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab')
    await expectExposed(dialog.locator(':focus'))
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '編集を続ける' }).click()
  await expect(first).toHaveValue('工程の入力保持を確認')
  await expectExposed(dialog.locator(':focus'))
})

test('allows selection, details and adding a child without horizontal scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/resources')
  const team = page.getByRole('button', { name: '作業班 2', exact: true })
  await team.click()
  await expect(page.getByRole('heading', { name: '作業班 2' })).toBeInViewport()
  const child = page
    .getByRole('listitem')
    .filter({ has: team })
    .getByRole('button', { name: '子資源を追加' })
  await expectExposed(child)
  await child.click()
  await expect(
    page
      .getByRole('dialog')
      .getByRole('combobox', { name: '所属', exact: true }),
  ).toHaveValue('作業班 2')
})

test('keeps load cells usable in a short landscape viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto('/capacity?projectId=project-2')
  await page.getByLabel('開始日').fill('2026-11-16')
  await page.getByLabel('完了日').fill('2026-11-30')
  const cell = page.getByRole('button', {
    name: /作業班 2.*2026-11-16.*能力なし/,
  })
  await cell.click()
  await expect(page.getByRole('dialog', { name: '寄与工程' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(cell).toBeFocused()
  await expectExposed(cell)
})

test('keeps date feedback aligned and visible without moving status across columns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects')
  await page.getByRole('button', { name: /東工場.*の基本情報を編集/ }).click()
  const editor = page.getByRole('dialog')
  const start = editor.getByLabel(/^開始日/)
  const end = editor.getByLabel(/^完了日/)
  const status = editor.getByLabel(/^状態/)
  await expect(end).toBeVisible()
  const statusLeft = await status.evaluate(
    (element) => element.getBoundingClientRect().left,
  )
  await end.fill('2026-02-30')
  await expect(end).toHaveAccessibleDescription(
    '日付を yyyy-MM-dd の形式で正しく入力してください',
  )
  await expectExposed(
    editor.getByText('日付を yyyy-MM-dd の形式で正しく入力してください'),
  )
  expect(
    await status.evaluate((element) => element.getBoundingClientRect().left),
  ).toBe(statusLeft)
  await end.fill('2026-01-01')
  await editor.getByRole('button', { name: '保存', exact: true }).click()
  await expect(end).toBeFocused()
  await expect(end).toHaveAccessibleDescription(
    '完了日は開始日以降にしてください',
  )
  await start.fill('2025-01-01')
  await expect(end).toHaveAttribute('aria-invalid', 'false')
  await expect(end).toHaveValue('2026-01-01')
})

test('returns to the project edit button or the search field after a filtered edit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects')
  const search = page.getByRole('searchbox')
  await search.fill('PJ-2026-001')
  const edit = page.getByRole('button', { name: /東工場.*の基本情報を編集/ })
  await edit.click()
  const dialog = page.getByRole('dialog')
  const code = dialog.getByLabel(/^案件番号/)
  await expect(code).toHaveValue('PJ-2026-001')
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()

  await edit.click()
  await code.fill('　 ')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(code).toBeFocused()
  await expect(code).toHaveAccessibleDescription('入力してください')
  await code.fill('QA-NEW-001')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(edit).toHaveCount(0)
  await expect(search).toHaveValue('PJ-2026-001')
  await expect(search).toBeFocused()
  await search.fill('QA-NEW-001')
  await expect(edit).toBeVisible()
})

for (const [path, action] of [
  ['/projects', '案件を追加'],
  ['/projects/project-1/processes', '新規工程'],
  ['/projects/project-1/wbs', 'タスクを追加'],
]) {
  test(`keeps an incomplete date until the user discards or clears it (${path})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(path)
    const opener = page.getByRole('button', { name: action, exact: true })
    await opener.click()
    const dialog = page.getByRole('dialog')
    const date = dialog.getByLabel(/^(予定)?開始日/).first()
    await expect(date).toHaveValue('')
    await date.fill('2026-1')
    await expect(date).toHaveAttribute('aria-invalid', 'true')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '編集を続ける' }).click()
    await expect(date).toHaveValue('2026-1')
    await date.clear()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
  })
}

test('keeps job details reachable when the project opens advanced filters on a short screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/jobs?projectId=project-1')
  await expect(page.getByRole('button', { name: '詳細条件' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  const list = page.locator('main [class*="tableScroll"]').first()
  await expect(list.locator('thead')).toBeVisible()
  expect(
    await list.evaluate((element) => element.clientHeight),
  ).toBeGreaterThanOrEqual(120)
  await list.scrollIntoViewIfNeeded()
  const action = list.locator('tbody td[data-kind="actions"] button').first()
  await action.click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('fits English document controls on the standalone process page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('表示密度', { exact: true }).selectOption('standard')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects/project-1/processes/process-1-5')
  const refresh = page.getByRole('button', { name: 'Refresh status' })
  await expect(refresh).toBeVisible()
  const main = page.getByRole('main')
  await expect
    .poll(() =>
      main.evaluate((element) => element.scrollWidth - element.clientWidth),
    )
    .toBe(0)
  await refresh.click()
  await expectExposed(refresh)
})
