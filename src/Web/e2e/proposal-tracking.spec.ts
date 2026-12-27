import { expect, test, type Locator, type Page } from '@playwright/test'

async function decide(
  page: Page,
  proposal: Locator,
  action: '承認' | '差し戻し',
  reason: string,
) {
  await proposal.getByRole('textbox', { name: '判定理由' }).fill(reason)
  await proposal.getByRole('button', { name: action, exact: true }).click()
  await page
    .getByRole('dialog', {
      name: action === '承認' ? '承認しますか？' : '差し戻しますか？',
    })
    .getByRole('button', { name: action, exact: true })
    .click()
  // The confirmation dialog also echoes the reason before the write finishes.
  await expect(
    proposal.getByRole('definition').filter({ hasText: reason }),
  ).toHaveText(reason)
}

async function requestGeneration(page: Page) {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1/generation')
  await page
    .getByLabel('利用するテンプレート版')
    .selectOption('template-standard')
  await page.getByRole('button', { name: '試算・差分表示' }).click()
  await page.getByRole('button', { name: '生成・再生成を適用' }).click()
  await expect(page.getByText(/3件の工程変更を申請します/)).toBeVisible()
  await page.getByLabel('適用理由').fill('工程の追加')
  await page.getByRole('button', { name: '確認', exact: true }).click()
  const notice = page.getByRole('link', { name: '工程生成 3件・承認待ち' })
  await expect(notice).toBeInViewport()
  return notice
}

test('generation links to its approval after reload and clears the notice when approved', async ({
  page,
}) => {
  const notice = await requestGeneration(page)
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'GEN-1', exact: true }),
  ).toHaveCount(0)
  await notice.click()
  const approval = page.getByRole('dialog', { name: '工程の追加' })
  const table = approval.getByRole('table').first()
  for (const name of [
    '標準工程',
    '標準カレンダー',
    'Workspace User',
    'いいえ',
  ]) {
    await expect(
      table.getByRole('cell', { name, exact: true }).first(),
    ).toBeVisible()
  }
  await expect(table).not.toContainText(
    /template-standard|calendar-standard|user-local|true|false|生成元/,
  )
  await table
    .getByRole('cell', { name: 'Workspace User', exact: true })
    .first()
    .scrollIntoViewIfNeeded()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/approval-values.png',
  })
  await decide(
    page,
    page.getByRole('dialog', { name: '工程の追加' }),
    '承認',
    '追加内容の確認完了',
  )
  await page.goto('/projects/project-1/processes')
  await expect(
    page.getByRole('button', { name: 'GEN-1', exact: true }),
  ).toBeVisible()
  await expect(notice).toHaveCount(0)
})

test('the pending generation link and selection count fit a narrow process list', async ({
  page,
}) => {
  await requestGeneration(page)
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('表示密度', { exact: true }).selectOption('standard')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/projects/project-1/processes')
  const notice = page.getByRole('link', {
    name: 'Generation (3) pending approval',
  })
  await expect(notice).toBeInViewport({ ratio: 0.99 })
  await expect(page.getByText('0 selected', { exact: true })).toBeInViewport({
    ratio: 0.99,
  })
  const main = page.getByRole('main')
  expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await notice.click()
  await expect(page.getByRole('dialog', { name: '工程の追加' })).toBeVisible()
})

test('the requester can find a return and propose a new shift from the original dates', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/projects/project-1/processes')
  await page.getByRole('checkbox', { name: /引渡しを選択$/ }).check()
  await page.locator('summary', { hasText: /^表示$/ }).click()
  await page.getByRole('button', { name: '日程変更案', exact: true }).click()
  const change = page.getByRole('dialog', { name: '変更プレビュー・申請' })
  const days = change.getByRole('spinbutton', { name: '移動日数' })
  const submit = async (shift: string, reason: string) => {
    await days.fill(shift)
    await change.getByRole('textbox', { name: '変更理由' }).fill(reason)
    await change.getByRole('button', { name: '再プレビュー' }).click()
    await change.getByRole('button', { name: '確定・申請' }).click()
    await expect(change).not.toBeVisible()
  }
  await submit('2', '2日移動')
  await page.goto('/approvals')
  await page.getByRole('button', { name: '2日移動', exact: true }).click()
  await decide(
    page,
    page.getByRole('dialog', { name: '2日移動' }),
    '差し戻し',
    '移動日数を再確認',
  )
  await page.goto('/approvals')
  const history = page.getByRole('link', { name: '自分の差し戻し履歴（1件）' })
  await expect(history).toBeInViewport()
  await history.click()
  await expect(
    page.getByText('移動日数を再確認', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '日程を修正して再申請' }).click()
  await expect(days).toHaveValue('2')
  await submit('3', '3日移動')
  await decide(
    page,
    page.getByRole('dialog', { name: '3日移動' }),
    '承認',
    '日程を確認済み',
  )
  await page.goto('/projects/project-1/processes')
  const row = page
    .getByRole('row')
    .filter({ has: page.getByRole('checkbox', { name: /引渡しを選択$/ }) })
  await expect(row).toContainText('2026-11-21')
  await expect(row).toContainText('2026-11-24')
})

test('生成の承認時に別案件と番号が重なった場合、相手の名前を出さずに差し戻せる', async ({
  page,
}) => {
  test.setTimeout(65000)
  const notice = await requestGeneration(page)
  await notice.click()
  const proposal = page.getByRole('dialog', { name: '工程の追加' })
  await expect(proposal).toBeVisible()
  // A global numbering policy is published and another project uses the
  // proposed number before this approver clicks Approve.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const read = indexedDB.open('process-workspace-v1')
        read.onerror = () => reject(read.error)
        read.onsuccess = () => {
          const db = read.result
          const tx = db.transaction('entities', 'readwrite')
          const entities = tx.objectStore('entities')
          const masters = entities.index('resource').getAll('masters')
          masters.onsuccess = () => {
            const policy = masters.result.find(
              (value) => value.entity.kind === 'progress-policy',
            )
            policy.entity.values.duplicateCode = 'all-projects'
            entities.put(policy)
          }
          const other = entities.get('processes:process-2-3')
          other.onsuccess = () => {
            other.result.entity.name = '別案件でのみ参照できる名前'
            other.result.entity.code = 'GEN-3'
            entities.put(other.result)
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
  )
  await proposal.getByLabel('判定理由').fill('番号を照合')
  await proposal.getByRole('button', { name: '承認', exact: true }).click()
  await page
    .getByRole('dialog', { name: '承認しますか？' })
    .getByRole('button', { name: '承認', exact: true })
    .click()
  await expect(
    proposal.getByRole('alert').filter({ hasText: '工程番号「GEN-3」' }),
  ).toBeInViewport({ ratio: 0.99 })
  await expect(proposal).not.toContainText('別案件でのみ参照できる名前')
  await expect(
    proposal.getByRole('heading', { name: '競合', exact: true }),
  ).toHaveCount(0)
  await expect(
    proposal.getByRole('button', { name: '差し戻し', exact: true }),
  ).toBeEnabled()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/generation-code-clash.png',
  })
  await decide(page, proposal, '差し戻し', '工程番号の再採番をお願いします')
})
