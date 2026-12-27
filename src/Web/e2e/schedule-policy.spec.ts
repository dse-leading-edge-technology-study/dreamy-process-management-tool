import { expect, test } from '@playwright/test'

test('稼働日の移動日数・作業日数と割当期間の方針を管理者が選べる', async ({
  page,
}) => {
  test.slow()
  const folder =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.goto('/admin?kind=calendar')
  await page
    .getByRole('button', { name: '標準カレンダー', exact: true })
    .click()
  const editor = page.getByRole('dialog', { name: '編集', exact: true })
  const unit = editor.getByLabel('休日をスキップするときの移動日数')
  const duration = editor.getByLabel('休日をスキップするときの作業日数')
  await expect(unit).toHaveValue('working')
  await expect(duration).toHaveValue('preserve-duration')
  await expect(duration.locator('option:checked')).toHaveText(
    '元の稼働日数を保つ',
  )
  await duration.scrollIntoViewIfNeeded()
  await page.screenshot({ path: folder + 'schedule-working.png' })
  await unit.selectOption('calendar')
  await duration.selectOption('adjust')
  await editor.getByRole('button', { name: '下書き保存' }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
  await page.goto('/admin?kind=capacity-policy')
  await page.getByRole('button', { name: '負荷方針', exact: true }).click()
  const allocations = editor.getByLabel('日程移動時の資源割当期間')
  await expect(allocations).toHaveValue('move')
  await allocations.selectOption('keep')
  await expect(allocations.locator('option:checked')).toHaveText(
    '日付を維持して注意を表示',
  )
  await page.screenshot({ path: folder + 'schedule-allocations.png' })
})

test('割当期間を固定すると移動プレビューに注意を表示する', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 870 })
  await page.goto('/projects/project-1/processes')
  const select = page.getByRole('checkbox', { name: /引渡しを選択$/ })
  await expect(select).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('process-workspace-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('entities', 'readwrite')
          const entities = tx.objectStore('entities')
          const policy = entities.get('masters:master-capacity-policy')
          policy.onsuccess = () => {
            policy.result.entity.values.allocationMove = 'keep'
            entities.put(policy.result)
          }
          const record = entities.get('processes:process-1-5')
          record.onsuccess = () => {
            const process = record.result.entity
            const resourceId = 'resource-person-1'
            process.resourceIds = [resourceId]
            process.resourceAllocations = [
              {
                id: 'fixed-period',
                resourceId,
                role: 'main',
                plannedEffort: 24,
                requiredPersons: null,
                requiredMachines: null,
                allocationRate: null,
                unit: 'h',
                effectiveStartDate: process.startDate,
                effectiveEndDate: process.endDate,
                assigneeIds: [],
                responsibleId: null,
              },
            ]
            entities.put(record.result)
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
  )
  await page.reload()
  await select.check()
  const shift = page.getByRole('button', { name: '日程変更案', exact: true })
  if (!(await shift.isVisible()))
    await page.locator('summary', { hasText: /^表示$/ }).click()
  await shift.click()
  const dialog = page.getByRole('dialog', { name: '変更プレビュー・申請' })
  await dialog.getByRole('spinbutton', { name: '移動日数' }).fill('10')
  await dialog
    .getByRole('textbox', { name: '変更理由' })
    .fill('担当者の期間を確認')
  await dialog.getByRole('button', { name: '再プレビュー' }).click()
  const warning = dialog.getByText(/資源割当期間を変更していません/)
  await expect(warning).toBeVisible()
  await expect(warning).toContainText('工程の期間外にあります')
  await warning.scrollIntoViewIfNeeded()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/schedule-fixed-dates.png',
  })
})
