import { expect, test } from '@playwright/test'

test('承認方針で承認者と代理を名前で選び、期間を指定してから保存する', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1440, height: 840 })
  await page.goto('/admin?kind=approval')
  await page.getByRole('button', { name: '日程承認', exact: true }).click()
  const editor = page.getByRole('dialog').first()
  await editor.getByLabel('承認対象', { exact: true }).selectOption('schedule')
  const principal = editor.getByRole('combobox', {
    name: '承認者',
    exact: true,
  })
  await expect(principal).toHaveCount(1)
  await principal.fill('佐藤')
  await page.getByRole('option', { name: '佐藤 一郎' }).click()
  const delegate = editor.getByRole('combobox', { name: '代理', exact: true })
  await delegate.fill('Workspace')
  await page.getByRole('option', { name: 'Workspace User' }).click()
  const save = editor.getByRole('button', { name: '下書き保存' })
  await save.click()
  await expect(editor.getByText(/代理開始日と代理終了日/)).toBeVisible()
  await editor.getByLabel('代理開始日').fill('2026-12-10')
  await editor.getByLabel('代理終了日').fill('2026-12-15')
  await save.click()
  await expect(page.getByText('下書きを保存しました')).toBeVisible()
  await principal.scrollIntoViewIfNeeded()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/approval-policy.png',
  })
  await page.reload()
  await page.getByRole('button', { name: '日程承認', exact: true }).click()
  await expect(principal).toHaveValue('佐藤 一郎')
  await expect(delegate).toHaveValue('Workspace User')
  await expect(editor.getByLabel('代理終了日')).toHaveValue('2026-12-15')
})

test('承認者が自分の代理を期間付きで登録し、再読み込み後に解除できる', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/approvals')
  const open = page.getByRole('button', { name: '自分の代理設定', exact: true })
  await expect(open).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('process-workspace-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('entities', 'readwrite')
          const records = tx.objectStore('entities')
          const policy = records.get('masters:master-approval')
          policy.onsuccess = () => {
            const row = policy.result
            row.entity.values = {
              ...row.entity.values,
              target: 'schedule',
              approverId: 'user-local',
            }
            records.put(row)
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
  )
  await open.click()
  const dialog = page.getByRole('dialog', { name: '自分の代理設定' })
  const person = dialog.getByRole('combobox', { name: '代理人', exact: true })
  await person.fill('佐藤')
  await page.getByRole('option', { name: '佐藤 一郎' }).click()
  const save = dialog.getByRole('button', { name: '保存', exact: true })
  await expect(save).toBeDisabled()
  await dialog.getByLabel('代理開始日').fill('2027-01-10')
  await dialog.getByLabel('代理終了日').fill('2027-01-09')
  await expect(save).toBeDisabled()
  await dialog.getByLabel('代理終了日').fill('2027-01-14')
  await expect(save).toBeEnabled()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/my-delegation.png',
  })
  await save.click()
  await expect(dialog).not.toBeVisible()
  await page.reload()
  await open.click()
  await expect(person).toHaveValue('佐藤 一郎')
  await expect(dialog.getByLabel('代理終了日')).toHaveValue('2027-01-14')
  await person.click()
  await page.getByRole('option', { name: '代理なし' }).click()
  await expect(dialog.getByRole('status')).toContainText(
    'この方針の代理を解除します',
  )
  await dialog.getByRole('button', { name: '代理を解除', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await page.reload()
  await open.click()
  await expect(person).toHaveValue('')
  await expect(dialog.getByLabel('代理終了日')).toBeDisabled()
})
