import { expect, test, type Page } from '@playwright/test'

async function submit(page: Page) {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1/processes')
  await page.getByRole('checkbox', { name: /引渡しを選択$/ }).check()
  const menu = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: /^表示$/ }) })
  await menu.locator('summary').click()
  await menu.getByRole('button', { name: '日程変更案', exact: true }).click()
  const change = page.getByRole('dialog', { name: '変更プレビュー・申請' })
  await change.getByLabel('移動日数').fill('2')
  await change.getByLabel('変更理由').fill('引渡しを延期')
  await change.getByRole('button', { name: '再プレビュー' }).click()
  await change.getByRole('button', { name: '確定・申請' }).click()
  await expect(change).not.toBeVisible()
}
async function updateProcess(page: Page, id: string, name: string) {
  await page.goto('/projects/project-1/processes/' + id)
  await page.getByRole('button', { name: '工程の編集' }).click()
  const editor = page.getByRole('dialog', { name: '工程の編集' })
  await editor.getByLabel('工程名').fill(name)
  await editor.getByRole('button', { name: '保存', exact: true }).click()
  await expect(editor).not.toBeVisible()
}
async function tryApproval(page: Page) {
  await page.goto('/approvals')
  await page.getByRole('button', { name: '引渡しを延期' }).click()
  const proposal = page.getByRole('dialog', { name: '引渡しを延期' })
  await proposal.getByLabel('判定理由').fill('日付を確認')
  await proposal.getByRole('button', { name: '承認', exact: true }).click()
  await page
    .getByRole('dialog', { name: '承認しますか？' })
    .getByRole('button', { name: '承認', exact: true })
    .click()
  return proposal
}
test('承認の競合時、工程名と差し戻し操作がスクロールせずに見える', async ({
  page,
}) => {
  await submit(page)
  await updateProcess(page, 'process-1-5', '引渡し（更新）')
  const proposal = await tryApproval(page)
  await expect(
    proposal.getByRole('alert').filter({ hasText: '工程「引渡し」' }),
  ).toBeInViewport({ ratio: 0.99 })
  const sendBack = proposal.getByRole('button', {
    name: '差し戻し',
    exact: true,
  })
  await expect(sendBack).toBeInViewport({ ratio: 0.99 })
  await expect(sendBack).toBeEnabled()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/approval-conflict.png',
  })
})

test('対象外の更新を確認したうえで承認を続けられる', async ({ page }) => {
  await submit(page)
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('process-workspace-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('entities', 'readwrite')
          const entities = tx.objectStore('entities')
          const rule = entities.get('masters:master-approval')
          rule.onsuccess = () => {
            rule.result.entity.values.scheduleConflict = 'confirm-again'
            entities.put(rule.result)
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
  )
  await updateProcess(page, 'process-1-3', '組立（更新）')
  const proposal = await tryApproval(page)
  const warning = proposal
    .getByRole('alert')
    .filter({ hasText: '申請外の工程' })
  await expect(warning).toBeInViewport({ ratio: 0.99 })
  await expect(
    proposal.getByRole('button', { name: '差し戻し', exact: true }),
  ).toBeEnabled()
  const confirm = proposal.getByRole('button', { name: '確認して承認' })
  await expect(confirm).toBeEnabled()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/approval-revision.png',
  })
  await confirm.click()
  const dialog = page.getByRole('dialog', { name: '承認しますか？' })
  await expect(dialog).toContainText('申請外の工程')
  await dialog.getByRole('button', { name: '承認', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect(proposal).toContainText('承認済')
  await expect(warning).not.toBeVisible()
})
