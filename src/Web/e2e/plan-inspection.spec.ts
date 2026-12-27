import { expect, test } from '@playwright/test'

test('計画を検査して工程を修正し、版の確定前に対象版のエラーを確認する', async ({
  page,
}) => {
  test.slow()
  const folder =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.setViewportSize({ width: 1440, height: 840 })
  await page.goto('/projects/project-1')
  const inspect = page.getByRole('button', { name: '計画の検査' })
  await expect(inspect).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('process-workspace-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('entities', 'readwrite')
          const store = tx.objectStore('entities')
          const current = store.get('processes:process-1-3')
          current.onsuccess = () => {
            current.result.entity.effort = null
            store.put(current.result)
          }
          const version = store.get('versions:version-1-1')
          version.onsuccess = () => {
            // The older source has different errors than the current project.
            const source = version.result.entity.snapshot.processes
            source[1].dependencies = [source[2].id]
            store.put(version.result)
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
  )
  await inspect.click()
  const results = page.getByRole('dialog', { name: '計画の検査' })
  const process = results.getByRole('link', { name: /組立/ })
  await expect(process).toBeVisible()
  await expect(results).toContainText('エラー 0件')
  await expect(results).toContainText('計画工数')
  await page.screenshot({ path: folder + 'plan-checks.png' })
  await process.click()
  await page.getByRole('button', { name: '工程の編集' }).click()
  const editor = page.getByRole('dialog', { name: '工程の編集' })
  await editor.getByLabel('計画工数').fill('12')
  await editor.getByRole('button', { name: '保存', exact: true }).click()
  await expect(editor).toBeHidden()
  await page.goBack()
  await expect(results).toContainText('5工程を検査')
  await expect(process).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.goto('/projects/project-1/versions')
  await page
    .getByRole('row')
    .filter({ hasText: '初期計画' })
    .getByRole('button', { name: '版を確定' })
    .click()
  const finalize = page.getByRole('dialog', { name: '版を確定' })
  await finalize.getByLabel('版名').fill('検査済計画')
  const save = finalize.getByRole('button', { name: '保存', exact: true })
  const confirm = finalize.getByRole('checkbox', { name: /エラーの内容を確認/ })
  await expect(save).toBeDisabled()
  await expect(confirm).toBeVisible()
  await finalize.getByRole('button', { name: /検査項目$/ }).click()
  await page.getByRole('option', { name: '循環する依存' }).click()
  const rows = finalize.getByRole('table').locator('tbody tr')
  await expect(rows).toHaveCount(2)
  await expect(rows).toContainText(['調達', '組立'])
  await confirm.scrollIntoViewIfNeeded()
  await page.screenshot({ path: folder + 'plan-checks-finalize.png' })
  await confirm.check()
  await expect(save).toBeEnabled()
  await save.click()
  await expect(finalize).toBeHidden()
  await expect(
    page.getByRole('row').filter({ hasText: '検査済計画' }),
  ).toBeVisible()
})

test('版方針に8項目と確定の設定があり、英語でも全工程の検査結果を絞り込める', async ({
  page,
}) => {
  test.slow()
  const folder =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/admin?kind=version-policy')
  const row = page.getByRole('row').filter({ hasText: 'VERSION-POLICY' })
  await row
    .getByRole('button', { name: '版方針', exact: true })
    .click({ timeout: 15000 })
  const editor = page.getByRole('dialog')
  await expect(
    editor.getByRole('combobox', { name: /計画の検査・/ }),
  ).toHaveCount(8)
  const cycle = editor.getByLabel('計画の検査・循環する依存')
  await expect(cycle).toHaveValue('error')
  await expect(
    editor.getByLabel('計画の検査・前後のつながりがない工程'),
  ).toHaveValue('warning')
  const allow = editor.getByLabel('エラーがあっても確認後に版の確定を許可')
  await expect(allow).toHaveValue('true')
  await allow.scrollIntoViewIfNeeded()
  await page.screenshot({ path: folder + 'plan-checks-policy.png' })
  await page.keyboard.press('Escape')
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects/project-4')
  await page.getByRole('button', { name: 'Check plan', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Check plan' })
  await expect(dialog).toContainText('186 processes checked')
  await dialog.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(dialog).toContainText('Page 2 of')
  await dialog.getByRole('button', { name: /Severity$/ }).click()
  await page.getByRole('option', { name: 'Warning', exact: true }).click()
  await expect(
    dialog.getByRole('cell', { name: 'Error', exact: true }),
  ).toHaveCount(0)
  await expect(dialog.getByText(/186 processes checked/)).toBeInViewport({
    ratio: 1,
  })
  await expect(
    dialog.getByRole('button', { name: 'Next', exact: true }),
  ).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: folder + 'plan-checks-english.png' })
})
