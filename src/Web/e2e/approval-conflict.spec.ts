import { expect, test } from '@playwright/test'

test('承認の競合時、工程名と差し戻し操作がスクロールせずに見える', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1/processes')
  await page.getByRole('checkbox', { name: /引渡しを選択$/ }).check()
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await page.getByRole('button', { name: '日程変更案', exact: true }).click()
  const change = page.getByRole('dialog', { name: '変更プレビュー・申請' })
  await change.getByLabel('移動日数').fill('2')
  await change.getByLabel('変更理由').fill('引渡しを延期')
  await change.getByRole('button', { name: '再プレビュー' }).click()
  await change.getByRole('button', { name: '確定・申請' }).click()
  await expect(change).not.toBeVisible()
  await page.goto('/projects/project-1/processes/process-1-5')
  await page.getByRole('button', { name: '工程の編集' }).click()
  const editor = page.getByRole('dialog', { name: '工程の編集' })
  await editor.getByLabel('工程名').fill('引渡し（更新）')
  await editor.getByRole('button', { name: '保存', exact: true }).click()
  await expect(editor).not.toBeVisible()
  await page.goto('/approvals')
  await page.getByRole('button', { name: '引渡しを延期' }).click()
  const proposal = page.getByRole('dialog', { name: '引渡しを延期' })
  await proposal.getByLabel('判定理由').fill('日付を確認')
  await proposal.getByRole('button', { name: '承認', exact: true }).click()
  await page
    .getByRole('dialog', { name: '承認しますか？' })
    .getByRole('button', { name: '承認', exact: true })
    .click()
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
