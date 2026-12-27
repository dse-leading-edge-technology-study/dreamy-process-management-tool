import { expect, test, type Page } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'

async function recover(page: Page, noun: '案件' | 'タスク', name: string) {
  const menu = page.getByRole('button', { name: noun + 'のその他の操作' })
  const selection = page.getByRole('checkbox', {
    name: new RegExp((noun === 'タスク' ? '^[0-9]+ ' : '') + name + 'を選択'),
  })
  await selection.check()
  await menu.click()
  await page.getByRole('button', { name: '選択した' + noun + 'を削除' }).click()
  const review = page.getByRole('dialog', { name: noun + 'の削除を確認' })
  await expect(review).toContainText(name)
  const confirmation = review.getByRole('button', { name: '削除', exact: true })
  await expect(confirmation).toBeEnabled()
  await confirmation.click()
  await expect(review).toBeHidden()
  await expect(selection).toHaveCount(0)
  await page.reload()
  await menu.click()
  await page
    .getByRole('button', { name: '削除済みの' + noun + 'を表示' })
    .click()
  const deleted = page.getByRole('dialog', {
    name: '削除済みの' + noun + 'を表示',
  })
  const search = deleted.getByRole('searchbox')
  await search.fill('該当しない項目')
  await expect(deleted).toContainText('該当する削除済みの項目はありません')
  await search.fill(name)
  await expect(deleted.getByRole('row').filter({ hasText: name })).toBeVisible()
  await page.screenshot({
    path:
      folder + (noun === '案件' ? 'restore-project' : 'restore-wbs') + '.png',
  })
  await deleted.getByRole('button', { name: '復元', exact: true }).click()
  const restore = page.getByRole('dialog', { name: noun + 'の復元を確認' })
  await restore.getByRole('button', { name: '復元', exact: true }).click()
  await expect(restore).toBeHidden()
  await expect(deleted).toContainText('を復元しました')
  await expect(deleted.getByRole('row').filter({ hasText: name })).toHaveCount(
    0,
  )
  await page.keyboard.press('Escape')
  await expect(selection).toBeVisible()
  await page.reload()
  await expect(selection).toBeVisible()
}

test('工程のある案件の削除を初期設定で断り、空の案件は削除と復元ができる', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1440, height: 820 })
  await page.goto('/projects')
  const menu = page.getByRole('button', { name: '案件のその他の操作' })
  const checkbox = page.getByRole('checkbox', { name: /東工場.*を選択/ })
  await checkbox.check()
  await menu.click()
  await page.getByRole('button', { name: '選択した案件を削除' }).click()
  const review = page.getByRole('dialog', { name: '案件の削除を確認' })
  await expect(review).toContainText('工程 5件、WBSタスク 5件')
  await expect(review).toContainText('工程がある案件は削除できません')
  await expect(
    review.getByRole('button', { name: '削除', exact: true }),
  ).toBeDisabled()
  await page.screenshot({ path: folder + 'block-project.png' })
  await page.keyboard.press('Escape')
  await checkbox.uncheck()
  await page.getByRole('button', { name: '案件を追加', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '案件を追加' })
  await editor.getByLabel(/^案件番号/).fill('PJ-TEST')
  await editor
    .getByLabel(/^案件名/)
    .first()
    .fill('試作治具の調達')
  await editor.getByLabel(/^開始日/).fill('2027-04-01')
  await editor.getByLabel(/^完了日/).fill('2027-04-20')
  await editor.getByRole('button', { name: '保存', exact: true }).click()
  await expect(editor).toBeHidden()
  await recover(page, '案件', '試作治具の調達')
})

test('WBSの下位タスク数と関連工程を表示し、追加タスクは削除・復元できる', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1/wbs')
  const first = page.getByRole('checkbox', {
    name: '1 設計を選択',
    exact: true,
  })
  await first.check()
  await page.getByRole('button', { name: 'タスクのその他の操作' }).click()
  await page.getByRole('button', { name: '選択したタスクを削除' }).click()
  const review = page.getByRole('dialog', { name: 'タスクの削除を確認' })
  await expect(review).toContainText('下位タスク 4件、関連工程 1件')
  await expect(review).toContainText(
    '下位タスクを先に移動または削除してください',
  )
  await expect(
    review.getByRole('button', { name: '削除', exact: true }),
  ).toBeDisabled()
  await page.screenshot({ path: folder + 'block-wbs.png' })
  await page.keyboard.press('Escape')
  await first.uncheck()
  await page.getByRole('button', { name: 'タスクを追加', exact: true }).click()
  const editor = page.getByRole('dialog', { name: 'タスクを追加' })
  await editor.getByRole('textbox', { name: /タスク名/ }).fill('出荷前の確認')
  await editor.getByRole('button', { name: 'タスクを保存' }).click()
  await expect(editor).toBeHidden()
  await recover(page, 'タスク', '出荷前の確認')
})

test('英語・ダーク表示で案件削除の影響件数と版方針の初期設定を確認できる', async ({
  page,
}) => {
  test.slow()
  await page.setViewportSize({ width: 1024, height: 680 })
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects')
  await page
    .getByRole('row')
    .filter({ hasText: 'PJ-2026-001' })
    .getByRole('checkbox')
    .check()
  await page.getByRole('button', { name: 'More project actions' }).click()
  await page.getByRole('button', { name: 'Delete selected project' }).click()
  const dialog = page.getByRole('dialog', { name: 'Confirm project deletion' })
  await expect(dialog).toContainText('Processes (5), WBS tasks (5)')
  await expect(
    dialog.getByRole('button', { name: 'Delete', exact: true }),
  ).toBeDisabled()
  await page.screenshot({ path: folder + 'block-project-en.png' })
  await page.goto('/admin?kind=version-policy')
  await page
    .getByRole('button', { name: 'Version policy', exact: true })
    .click()
  const policy = page.getByLabel('Deleting a project with processes')
  await expect(policy).toHaveValue('reject')
  await policy.selectOption('cascade')
  await expect(policy).toHaveValue('cascade')
})

test('全案件共通の工程番号が別の案件で使用された場合は案件ごとの復元を止める', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/projects')
  const project = page.getByRole('checkbox', { name: /東工場.*を選択/ })
  await expect(project).toBeVisible()
  // Configure the published policies, then emulate a code change made by a
  // different project editor while the original project is deleted.
  async function configure(reused: boolean) {
    await page.evaluate(
      (reused) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('process-workspace-v1')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const db = request.result
            const tx = db.transaction('entities', 'readwrite')
            const store = tx.objectStore('entities')
            if (reused) {
              const process = store.get('processes:process-2-3')
              process.onsuccess = () => {
                process.result.entity.code = 'PJ-2026-001-5'
                store.put(process.result)
              }
            } else {
              for (const [name, key, value] of [
                ['master-version-policy', 'projectDeletion', 'cascade'],
                ['master-progress-policy', 'duplicateCode', 'all-projects'],
              ]) {
                const master = store.get('masters:' + name)
                master.onsuccess = () => {
                  master.result.entity.values[key] = value
                  store.put(master.result)
                }
              }
            }
            tx.oncomplete = () => {
              db.close()
              resolve()
            }
            tx.onabort = () => reject(tx.error)
          }
        }),
      reused,
    )
  }
  await configure(false)
  const menu = page.getByRole('button', { name: '案件のその他の操作' })
  await project.check()
  await menu.click()
  await page.getByRole('button', { name: '選択した案件を削除' }).click()
  const confirm = page.getByRole('dialog', { name: '案件の削除を確認' })
  await confirm.getByRole('button', { name: '削除', exact: true }).click()
  await expect(project).toHaveCount(0)
  await configure(true)
  await page.reload()
  await menu.click()
  await page.getByRole('button', { name: '削除済みの案件を表示' }).click()
  await page
    .getByRole('dialog', { name: '削除済みの案件を表示' })
    .getByRole('button', { name: '復元', exact: true })
    .click()
  const restore = page.getByRole('dialog', { name: '案件の復元を確認' })
  await expect(restore.getByRole('alert')).toContainText(
    '工程番号「PJ-2026-001-5」',
  )
  await expect(
    restore.getByRole('button', { name: '復元', exact: true }),
  ).toBeDisabled()
  await expect(restore).not.toContainText('物流ライン構築')
  await page.screenshot({ path: folder + 'restore-project-conflict.png' })
})
