import { expect, test } from '@playwright/test'

for (const width of [1024, 1280, 1440]) {
  test(`resource settings and creation fit at ${width}px`, async ({ page }) => {
    const en = width === 1024
    await page.setViewportSize({ width, height: width === 1024 ? 768 : 749 })
    await page.goto('/settings')
    if (en) {
      await page.getByLabel('言語', { exact: true }).selectOption('en')
      await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
      await page.getByRole('button', { name: '保存', exact: true }).click()
      await expect(
        page.getByRole('heading', { name: 'Settings' }),
      ).toBeVisible()
    }
    await page
      .getByRole('link', { name: en ? 'Resources' : '資源', exact: true })
      .click()
    const settings = page.getByRole('button', {
      name: en ? 'Resource hierarchy settings' : '資源の階層設定',
    })
    await expect(settings).toBeVisible()
    await expect(
      page.getByRole('button', {
        name: en ? 'Team 1' : '作業班 1',
        exact: true,
      }),
    ).toBeVisible()
    const clipped = () =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll('main button, [role=dialog] button'),
        ].some(
          (button) =>
            button.scrollWidth > button.clientWidth + 1 ||
            button.getBoundingClientRect().right > window.innerWidth + 1,
        ),
      )
    expect(await clipped()).toBe(false)
    await settings.click()
    const dialog = page.getByRole('dialog')
    const name = en ? 'Team division' : '作業グループ'
    await dialog
      .getByLabel(en ? 'Level 3 (English)' : '3 段目（日本語）')
      .fill(name)
    await dialog
      .getByRole('button', { name: en ? 'Remove level 4' : '4 段目を外す' })
      .click()
    expect(await clipped()).toBe(false)
    await dialog
      .getByRole('button', { name: en ? 'Save' : '保存', exact: true })
      .click()
    await expect(dialog).toBeHidden()
    await page.reload()
    const team = page
      .getByRole('listitem')
      .filter({ hasText: en ? 'Team 1' : '作業班 1' })
      .first()
    await expect(team).toContainText(name)
    await team
      .getByRole('button', { name: en ? 'Add child resource' : '子資源を追加' })
      .click()
    const select = dialog.getByLabel(en ? 'Resource type' : '資源種別')
    await expect(select).toHaveValue('user')
    await expect(select.locator('option')).toHaveText(
      en
        ? ['Not set', 'Company', 'Department', name, 'Person', 'Machine']
        : ['未設定', '会社', '部署', name, '人', '機械'],
    )
    await expect(
      dialog.getByRole('combobox', {
        name: en ? 'Parent' : '所属',
        exact: true,
      }),
    ).toHaveValue(en ? 'Team 1' : '作業班 1')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
}
test('a new department can be approved and assigned to a process', async ({
  page,
}) => {
  await page.goto('/resources')
  await page.getByRole('button', { name: '資源を追加', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '新規作成' })
  await editor.getByLabel('管理番号').fill('QA')
  await editor.getByLabel('日本語名称').fill('品質保証部')
  await editor.getByLabel('資源種別').selectOption('department')
  await editor.getByLabel('カレンダー').selectOption('calendar-standard')
  await editor.getByRole('button', { name: '下書き保存' }).click()
  await editor.getByRole('button', { name: '試算', exact: true }).click()
  const trial = page.getByRole('dialog', { name: '試算' })
  await trial.getByRole('button', { name: '試算を実行' }).click()
  await expect(trial.getByText('エラーなし')).toBeVisible()
  await expect(trial.getByRole('status')).toContainText('有効工数が未設定')
  await expect(trial.getByRole('status')).toContainText(
    '負荷率を計算できません',
  )
  await trial.locator('footer').getByRole('button', { name: '閉じる' }).click()
  await expect(trial).toBeHidden()
  await editor.getByRole('button', { name: '利用開始を申請' }).click()
  const request = page.getByRole('dialog', { name: '利用開始を申請' })
  await request.getByLabel('申請理由').fill('新部署の登録')
  await request.getByRole('button', { name: '申請を送信' }).click()
  await expect(request).toBeHidden()
  await page.goto('/approvals')
  await page.getByRole('button', { name: '新部署の登録', exact: true }).click()
  const approval = page.getByRole('dialog', { name: '新部署の登録' })
  await approval.getByRole('textbox', { name: '判定理由' }).fill('確認済み')
  await approval.getByRole('button', { name: '承認', exact: true }).click()
  await page
    .getByRole('dialog', { name: '承認しますか？' })
    .getByRole('button', { name: '承認', exact: true })
    .click()
  await expect(approval.getByText('承認済', { exact: true })).toBeVisible()
  await page.goto('/projects/project-1/processes/new')
  const resource = page.getByRole('checkbox', { name: '品質保証部' })
  await resource.check()
  await expect(resource).toBeChecked()
})

test('removing a resource requires confirmation and allows restoration', async ({
  page,
}) => {
  await page.goto('/resources')
  await page.getByRole('button', { name: '資源を追加', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '新規作成' })
  await editor.getByLabel('管理番号').fill('DR-1')
  await editor.getByLabel('日本語名称').fill('試作設備')
  await editor.getByLabel('資源種別').selectOption('machine')
  await editor.getByLabel('カレンダー').selectOption('calendar-standard')
  await editor.getByRole('button', { name: '下書き保存' }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
  await editor.locator('footer').getByRole('button', { name: '閉じる' }).click()
  await expect(editor).toBeHidden()
  const resource = page.getByRole('button', { name: '試作設備', exact: true })
  await resource.click()
  await page.getByRole('button', { name: '「試作設備」の操作' }).click()
  await page.getByRole('button', { name: '削除', exact: true }).click()
  const confirmation = page.getByRole('dialog', {
    name: '設定を削除しますか？',
  })
  await expect(confirmation).toContainText('試作設備')
  await confirmation.getByRole('button', { name: '確認', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(resource).toHaveCount(0)
  await page.getByRole('button', { name: '復元', exact: true }).click()
  await expect(resource).toBeVisible()
})

test('resource pickers keep tree order, identify namesakes and retain filtered assignments', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/resources')
  await expect(
    page.getByRole('button', { name: '作業班 1', exact: true }),
  ).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('process-workspace-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('entities', 'readwrite')
          const store = tx.objectStore('entities')
          for (const kind of ['masters', 'resources']) {
            const read = store.get(kind + ':resource-1')
            read.onsuccess = () => {
              // Reverse the ID order of the children relative to their parents.
              for (const [id, name, parentId] of [
                ['tree-c', '検査部', null],
                ['tree-d', '製造部', null],
                ['tree-b', '担当班', 'tree-c'],
                ['tree-a', '担当班', 'tree-d'],
              ]) {
                const entity = {
                  ...read.result.entity,
                  id,
                  code: id,
                  name,
                  names: { ja: name, en: name },
                }
                if (kind === 'masters')
                  entity.values = { ...entity.values, parentId }
                else entity.parentId = parentId
                store.put({ key: kind + ':' + id, resource: kind, entity })
              }
            }
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
  )
  const paths = ['検査部 › 担当班', '製造部 › 担当班']
  await page.reload()
  await page.getByRole('button', { name: '資源を追加', exact: true }).click()
  const parent = page.getByRole('combobox', { name: '所属', exact: true })
  await parent.fill('担当班')
  await expect(page.getByRole('option')).toHaveText(paths)
  await parent.press('ArrowDown')
  await parent.press('Enter')
  await expect(parent).toHaveValue(paths[0])
  await parent.fill('見つからない')
  await parent.press('Tab')
  await expect(parent).toHaveValue(paths[0])

  await page.goto('/projects/project-1/processes/new')
  const search = page.getByRole('searchbox', { name: '資源名・所属で絞り込み' })
  await search.fill('担当班')
  const assignments = page.getByRole('group', { name: '資源割当' })
  await expect(
    assignments.locator('label:has(input[type=checkbox])'),
  ).toHaveText(paths)
  const choice = assignments.getByRole('checkbox', { name: paths[1] })
  await choice.check()
  await search.fill('検査部')
  await expect(choice).toHaveCount(0)
  await search.clear()
  await expect(choice).toBeChecked()

  await page.goto('/capacity')
  const filter = page.getByRole('combobox', { name: '資源', exact: true })
  await filter.fill('担当班')
  await expect(page.getByRole('option')).toHaveText(paths)
  await page.getByRole('option', { name: paths[1] }).click()
  await expect(page).toHaveURL(/selected=tree-a/)
  await expect(filter).toHaveValue(paths[1])
  await filter.fill('すべて')
  await page.getByRole('option', { name: 'すべての資源' }).click()
  await expect(page).toHaveURL(/\/capacity$/)
})
