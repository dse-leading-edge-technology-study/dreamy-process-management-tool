import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

function capture(page: Page, info: TestInfo) {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  const folder = path.resolve(
    process.cwd(),
    '..',
    '..',
    'screenshots',
    `${stamp}-workflow-${info.parallelIndex}`,
  )
  let index = 0
  return async (name: string) => {
    await mkdir(folder, { recursive: true })
    await page.screenshot({
      path: path.join(folder, `${pad(++index)}-${name}.png`),
    })
  }
}

function deliveryRow(page: Page) {
  return page.getByRole('row').filter({
    has: page.getByRole('checkbox', { name: /引渡しを選択$/ }),
  })
}

test('unavailable actions explain prerequisites and selected projects open the appropriate Gantt', async ({
  page,
}, info) => {
  const shot = capture(page, info)
  await page.goto('/projects')
  const gantt = page.getByRole('button', {
    name: '選択案件のガント',
    exact: true,
  })
  await expect(gantt).toBeDisabled()
  await expect(gantt).toHaveAccessibleDescription('案件を選択してください。')
  const explanation = page.getByRole('group', {
    name: '選択案件のガント',
    exact: true,
  })
  await explanation.focus()
  await expect(page.getByRole('tooltip')).toHaveText('案件を選択してください。')
  await shot('keyboard-disabled-reason')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await explanation.hover()
  await expect(page.getByRole('tooltip')).toBeVisible()
  await page
    .getByRole('checkbox', { name: '東工場 生産ライン更新を選択', exact: true })
    .check()
  await gantt.click()
  await expect(page).toHaveURL(/\/projects\/project-1\/gantt$/)
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await expect(
    page.getByRole('button', { name: '工程詳細', exact: true }),
  ).toBeVisible()
  await shot('single-project-gantt')

  await page.goto('/projects')
  await page
    .getByRole('checkbox', { name: '東工場 生産ライン更新を選択', exact: true })
    .check()
  await page
    .getByRole('checkbox', { name: '物流ライン構築を選択', exact: true })
    .check()
  await gantt.click()
  await expect(page).toHaveURL(
    /\/cross-projects\/gantt\?projects=project-1,project-2$/,
  )
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await expect(
    page.getByRole('button', { name: '工程詳細', exact: true }),
  ).toBeVisible()
  await shot('cross-project-gantt')

  const dataRow = page.getByRole('row').filter({
    has: page.getByRole('checkbox', { name: /を選択$/ }),
  })
  // Each route's readiness signal: the snapshot below must see the settled
  // page, including disabled actions rendered only after data arrives.
  for (const [route, action, ready] of [
    ['processes', '工程詳細', () => expect(deliveryRow(page)).toBeVisible()],
    [
      'wbs',
      'タスクを編集',
      async () => {
        await expect(dataRow.first()).toBeVisible()
        await expect(
          page.getByRole('button', { name: 'タスクを追加', exact: true }),
        ).toBeEnabled()
      },
    ],
    [
      'generation',
      '試算・差分表示',
      () =>
        expect(
          page.getByRole('combobox', { name: '利用するテンプレート版' }),
        ).toBeVisible(),
    ],
    [
      'versions',
      '比較する',
      () =>
        expect(
          page.getByRole('cell', { name: '初期計画', exact: true }),
        ).toBeVisible(),
    ],
  ] as const) {
    await page.goto(`/projects/project-1/${route}`)
    await ready()
    await expect(
      page.getByRole('status').filter({ hasText: /^(読み込み中|読込中)$/ }),
    ).toHaveCount(0)
    if (route === 'processes')
      await page.locator('summary', { hasText: /^表示$/ }).click()
    await expect(
      page.getByRole('button', { name: action, exact: true }).first(),
    ).toBeDisabled()
    // Query inside one evaluation: evaluateAll resolves its selector in a
    // separate round trip, so a button changed meanwhile would be misjudged.
    const missing = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>('button:disabled')]
        .filter(
          (button) =>
            !(button.getAttribute('aria-describedby') ?? '')
              .split(/\s+/)
              .some((id) => document.getElementById(id)?.textContent?.trim()),
        )
        .map(
          (button) => button.getAttribute('aria-label') || button.textContent,
        ),
    )
    expect(missing, `${route}: disabled actions without explanations`).toEqual(
      [],
    )
    await page.getByRole('group', { name: action, exact: true }).focus()
    await expect(page.getByRole('tooltip')).toBeVisible()
    await shot(`${route}-disabled-reason`)
  }
})

test('a schedule proposal changes canonical dates only after approval and survives reload', async ({
  page,
}, info) => {
  // Submitting, approving and restoring span ten page loads and twelve
  // screenshots. Allow time for the full flow without changing assertions.
  test.slow()
  const shot = capture(page, info)
  await page.goto('/projects/project-1/processes')
  const row = deliveryRow(page)
  await expect(row).toBeVisible()
  const start = await row.getByRole('cell').nth(5).innerText()
  const end = await row.getByRole('cell').nth(6).innerText()
  await shot('initial-schedule')

  await row.getByRole('checkbox').check()
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await page.getByRole('button', { name: '日程変更案', exact: true }).click()
  const preview = page.getByRole('dialog', { name: '変更プレビュー・申請' })
  await preview.getByRole('spinbutton', { name: '移動日数' }).fill('2')
  await preview.getByRole('textbox', { name: '変更理由' }).fill('予定日を調整')
  await shot('proposal-input')
  await preview.getByRole('button', { name: '再プレビュー' }).click()
  await expect(preview.getByRole('table')).toContainText('2026-11-20')
  await expect(preview.getByRole('table')).toContainText('2026-11-23')
  await shot('proposal-preview')
  await preview.getByRole('button', { name: '確定・申請' }).click()
  await expect(preview).not.toBeVisible()
  await expect(row.getByRole('cell').nth(5)).toHaveText(start)
  await expect(row.getByRole('cell').nth(6)).toHaveText(end)
  await shot('pending-canonical-unchanged')

  await page.goto('/approvals')
  await page.getByRole('button', { name: '予定日を調整', exact: true }).click()
  const approval = page.getByRole('dialog', { name: '予定日を調整' })
  await approval.getByRole('textbox', { name: '判定理由' }).fill('確認済み')
  await shot('approval-detail')
  await approval.getByRole('button', { name: '承認', exact: true }).click()
  const confirmation = page.getByRole('dialog', { name: '承認しますか？' })
  await expect(confirmation).toBeVisible()
  await shot('approval-confirmation')
  await confirmation.getByRole('button', { name: '承認', exact: true }).click()
  await expect(approval.getByText('承認済', { exact: true })).toBeVisible()
  await expect
    .poll(() =>
      approval.evaluate((element) => element.contains(document.activeElement)),
    )
    .toBe(true)
  await shot('approved-with-focus')

  await page.goto('/projects/project-1/versions')
  const approvedVersion = page.getByRole('row').filter({
    has: page.getByRole('link', { name: 'Workspace User', exact: true }),
  })
  await expect(approvedVersion).toBeVisible()
  await expect(approvedVersion.getByRole('cell').nth(5)).not.toHaveText('—')
  await shot('approved-version-metadata')

  await page.goto('/projects/project-1/processes')
  await page.reload()
  await expect(deliveryRow(page).getByRole('cell').nth(5)).toHaveText(
    '2026-11-20',
  )
  await expect(deliveryRow(page).getByRole('cell').nth(6)).toHaveText(
    '2026-11-23',
  )
  await shot('approved-persisted-schedule')

  await page.goto('/projects/project-1/versions')
  await page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: '初期計画', exact: true }) })
    .getByRole('button', { name: '復元', exact: true })
    .click()
  const restore = page.getByRole('dialog', { name: '復元', exact: true })
  await restore.getByRole('button', { name: /復元範囲$/ }).click()
  await page.getByRole('option', { name: '工程', exact: true }).click()
  await restore
    .getByRole('textbox', { name: '復元理由' })
    .fill('初期計画へ戻す')
  await restore.getByRole('button', { name: '復元プレビュー' }).click()
  await expect(restore.getByRole('table')).toContainText('2026-11-18')
  await shot('restore-preview')
  await restore.getByRole('button', { name: '復元申請', exact: true }).click()
  await expect(
    restore.getByText('復元申請を受け付けました', { exact: true }),
  ).toBeVisible()
  await page.goto('/projects/project-1/processes')
  await expect(deliveryRow(page).getByRole('cell').nth(5)).toHaveText(
    '2026-11-20',
  )
  await shot('restore-pending-canonical-unchanged')
  await page.goto('/approvals')
  await page
    .getByRole('button', { name: '初期計画へ戻す', exact: true })
    .click()
  const restoreApproval = page.getByRole('dialog', { name: '初期計画へ戻す' })
  await restoreApproval
    .getByRole('textbox', { name: '判定理由' })
    .fill('確認済み')
  await restoreApproval
    .getByRole('button', { name: '承認', exact: true })
    .click()
  await page
    .getByRole('dialog', { name: '承認しますか？' })
    .getByRole('button', { name: '承認', exact: true })
    .click()
  await expect(
    restoreApproval.getByText('承認済', { exact: true }),
  ).toBeVisible()
  await page.goto('/projects/project-1/processes')
  await page.reload()
  await expect(deliveryRow(page).getByRole('cell').nth(5)).toHaveText(start)
  await expect(deliveryRow(page).getByRole('cell').nth(6)).toHaveText(end)
  await shot('restored-persisted-schedule')
})

test('all four planning modes retain selection and the visible date period', async ({
  page,
}, info) => {
  const shot = capture(page, info)
  await page.goto('/projects/project-1/processes')
  await deliveryRow(page).getByRole('checkbox').check()
  // Choosing a mode closes the view menu, so reopen it before using its options.
  const viewMenu = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: /^表示$/ }) })
    .first()
  const openViewMenu = async () => {
    if (!(await viewMenu.evaluate((element) => element.hasAttribute('open'))))
      await viewMenu.locator('summary').first().click()
  }
  await openViewMenu()
  await page.getByRole('button', { name: '左右分割', exact: true }).click()
  await openViewMenu()
  await page.getByRole('textbox', { name: '表示開始日' }).fill('2026-11-01')
  await page.getByRole('textbox', { name: '表示完了日' }).fill('2026-12-15')
  await shot('selection-and-period')

  for (const [index, mode] of [
    '左右分割',
    '上下分割',
    'ガントのみ',
    '工程一覧のみ',
  ].entries()) {
    const button = page.getByRole('button', { name: mode, exact: true })
    await openViewMenu()
    await button.click()
    await openViewMenu()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(
      page.getByRole('status').filter({ hasText: /^1件選択$/ }),
    ).toBeVisible()
    if (mode !== '工程一覧のみ') {
      await expect(
        page.getByRole('textbox', { name: '表示開始日' }),
      ).toHaveValue('2026-11-01')
      await expect(
        page.getByRole('textbox', { name: '表示完了日' }),
      ).toHaveValue('2026-12-15')
    } else {
      await expect(
        page.getByRole('textbox', { name: '表示開始日' }),
      ).toHaveCount(0)
    }
    await shot(`mode-${index + 1}`)
  }
})

test('export controls download real Excel data and a Japanese-font PDF', async ({
  page,
}, info) => {
  const shot = capture(page, info)
  await page.goto('/jobs')
  for (const format of ['xlsx', 'pdf']) {
    const name = `工程出力 ${format}`
    await page.getByRole('button', { name: '出力条件', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '出力条件' })
    await dialog.getByRole('button', { name: /案件$/ }).click()
    await page.getByRole('option', { name: /東工場 生産ライン更新/ }).click()
    await dialog.getByRole('textbox', { name: '処理名' }).fill(name)
    if (format === 'pdf') {
      await dialog.getByRole('button', { name: /形式$/ }).click()
      await page.getByRole('option', { name: /PDF/ }).click()
    }
    await shot(`${format}-export-settings`)
    await dialog.getByRole('button', { name: '出力を開始' }).click()
    await expect(dialog).not.toBeVisible()
    const details = page.getByRole('dialog', { name: '処理詳細' })
    await expect(details.getByText('完了', { exact: true })).toBeVisible()
    await expect(details).not.toContainText(
      /"projectId"\s*:|"direction"\s*:|"limit"\s*:/,
    )
    await expect(details).toContainText('東工場 生産ライン更新')
    const downloadEvent = page.waitForEvent('download')
    await details.getByRole('button', { name: 'ダウンロード' }).click()
    const download = await downloadEvent
    expect(download.suggestedFilename()).toMatch(new RegExp(`\\.${format}$`))
    const file = info.outputPath(`processes.${format}`)
    await download.saveAs(file)
    const bytes = await readFile(file)
    if (format === 'xlsx') {
      const { default: ExcelJS } = await import('exceljs')
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(new Uint8Array(bytes).buffer)
      const cells: string[] = []
      workbook.eachSheet((sheet) =>
        sheet.eachRow((worksheetRow) =>
          worksheetRow.eachCell((cell) => cells.push(String(cell.value))),
        ),
      )
      expect(cells).toContain('PJ-2026-001-1')
      expect(cells).toContain('設計')
    } else {
      const { PDFDocument, PDFDict, PDFName } = await import('pdf-lib')
      const document = await PDFDocument.load(bytes)
      expect(document.getPageCount()).toBeGreaterThan(0)
      const fonts = document
        .getPages()[0]!
        .node.Resources()
        ?.lookup(PDFName.of('Font'), PDFDict)
      const names = fonts
        ?.values()
        .map((font) =>
          document.context
            .lookup(font, PDFDict)
            .get(PDFName.of('BaseFont'))
            ?.toString(),
        )
      expect(names?.join(' ')).toMatch(/NotoSansCJKjp/)
    }
    await shot(`${format}-download-complete`)
    await details.getByRole('button', { name: '戻る', exact: true }).click()
    await expect(details).not.toBeVisible()
  }
})

test('process attachments preserve their content across a reload', async ({
  page,
}, info) => {
  const shot = capture(page, info)
  const content = Buffer.from('検査記録\n確認済み', 'utf8')
  await page.goto('/projects/project-1/processes/process-1-5')
  await page.getByRole('button', { name: /登録方式$/ }).click()
  await page.getByRole('option', { name: /ファイル/ }).click()
  await page
    .getByRole('button', { name: 'ファイル', exact: true })
    .setInputFiles({
      name: '検査記録.txt',
      mimeType: 'text/plain',
      buffer: content,
    })
  await page
    .getByRole('textbox', { name: '文書名', exact: true })
    .fill('検査記録')
  await shot('attachment-input')
  await page.getByRole('button', { name: '登録', exact: true }).click()
  const row = page.getByRole('row').filter({ hasText: '検査記録' })
  await expect(row).toBeVisible()
  await shot('attachment-registered')
  await page.reload()
  await expect(row).toBeVisible()
  await page
    .getByRole('button', { name: '最新の情報に更新', exact: true })
    .click()
  await expect(
    row.getByRole('button', { name: 'ダウンロード', exact: true }),
  ).toBeEnabled()
  const downloadEvent = page.waitForEvent('download')
  await row.getByRole('button', { name: 'ダウンロード', exact: true }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('検査記録.txt')
  const file = info.outputPath('inspection.txt')
  await download.saveAs(file)
  expect(await readFile(file)).toEqual(content)
  await shot('attachment-reloaded-and-downloaded')
  const detailUrl = page.url()
  await page.getByRole('button', { name: '戻る', exact: true }).click()
  await expect(page).toHaveURL(detailUrl)
  await expect(
    page.getByRole('region', { name: 'PJ-2026-001-5 引渡し', exact: true }),
  ).toBeFocused()
  await shot('attachment-return-to-detail')
})
