import { expect, test } from '@playwright/test'

test('個人休暇を承認すると対象者の休暇期間だけ有効工数が減る', async ({
  page,
}) => {
  test.slow()
  const folder =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.setFixedTime(new Date('2027-01-20T03:00:00Z'))
  await page.goto('/admin?kind=calendar')
  await page
    .getByRole('button', { name: '標準カレンダー', exact: true })
    .click()
  const editor = page.getByRole('dialog', { name: '編集', exact: true })
  await editor.getByRole('button', { name: /2027-01-21.*稼働日/ }).click()
  const days = page.getByRole('dialog', { name: '稼働日・休日・休暇の設定' })
  await days.getByLabel('終了日').fill('2027-01-22')
  await days.getByLabel('変更内容').selectOption({ label: '個人休暇' })
  await days
    .getByLabel('休暇を取る人')
    .selectOption({ label: '佐藤 一郎 · EMP-001' })
  await days.getByLabel('休暇名').fill('有給休暇')
  await page.screenshot({ path: folder + 'calendar-leave.png' })
  await days.getByRole('button', { name: '2日間に適用' }).click()
  await expect(
    editor.getByRole('button', { name: /2027-01-2[12].*休暇 1人/ }),
  ).toHaveCount(2)

  await editor.getByRole('button', { name: '下書き保存' }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
  await editor.getByRole('button', { name: '試算', exact: true }).click()
  const trial = page.getByRole('dialog', { name: '試算' })
  await trial.getByRole('button', { name: '試算を実行' }).click()
  await expect(trial.getByText('エラーなし')).toBeVisible()
  await trial.locator('footer').getByRole('button', { name: '閉じる' }).click()
  await editor.getByRole('button', { name: '利用開始を申請' }).click()
  const request = page.getByRole('dialog', { name: '利用開始を申請' })
  const reason = '佐藤さんの有給休暇を反映'
  await request.getByLabel('申請理由').fill(reason)
  await request.getByRole('button', { name: '申請を送信' }).click()
  await expect(request).toBeHidden()

  const timeline = page.getByRole('region', { name: '負荷', exact: true })
  async function checkCapacity(name: string, date: string, hours: number) {
    const label = `${name} · ${date}`
    await timeline.getByRole('button', { name: label }).focus()
    const tooltip = page.getByRole('tooltip').filter({ hasText: label })
    await expect(
      tooltip.getByText(`有効工数: ${hours}`, { exact: true }),
    ).toBeVisible()
  }
  await page.goto('/capacity')
  await checkCapacity('佐藤 一郎', '2027-01-21', 8)

  await page.goto('/approvals')
  await page.getByRole('button', { name: reason }).click()
  const proposal = page.getByRole('dialog', { name: reason })
  await proposal.getByLabel('判定理由').fill('日付と対象者を確認')
  await proposal.getByRole('button', { name: '承認', exact: true }).click()
  await page
    .getByRole('dialog', { name: '承認しますか？' })
    .getByRole('button', { name: '承認', exact: true })
    .click()
  await expect(proposal.getByText('承認済', { exact: true })).toBeVisible()

  await page.goto('/capacity')
  await checkCapacity('佐藤 一郎', '2027-01-20', 8)
  await checkCapacity('佐藤 一郎', '2027-01-21', 0)
  await page.screenshot({ path: folder + 'calendar-leave-capacity.png' })
  await checkCapacity('佐藤 一郎', '2027-01-22', 0)
  await checkCapacity('鈴木 花子', '2027-01-21', 8)
})
