import { expect, test } from '@playwright/test'

test('担当者の同姓同名を区別し、長い所属名でもチェックボックスの大きさが変わらない', async ({
  page,
}) => {
  test.slow()
  const folder =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  const detail = '/projects/project-1/processes/process-1-3'
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(detail)
  await expect(page.getByRole('button', { name: '工程の編集' })).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('process-workspace-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('entities', 'readwrite')
          const store = tx.objectStore('entities')
          const read = store.get('resources:resource-person-1')
          read.onsuccess = () => {
            for (const [id, kind, parentId, name, code] of [
              ['a-company', 'organization', null, 'テスト会社', 'HQ'],
              ['a-division', 'department', 'a-company', '生産技術部', 'D1'],
              ['a-group', 'group', 'a-division', '組立グループ', 'G1'],
              ['a-cell', 'cell', 'a-group', '第1セル', 'C1'],
              ['a-user', 'user', 'a-cell', '青木 太郎', 'EMP-A'],
              ['b-user', 'user', 'a-group', '青木 太郎', 'EMP-B'],
            ] as const) {
              store.put({
                key: 'resources:' + id,
                resource: 'resources',
                entity: {
                  ...read.result.entity,
                  id,
                  kind,
                  parentId,
                  name,
                  names: { ja: name, en: name },
                  code,
                },
              })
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
  await page.reload()
  await page.getByRole('button', { name: '工程の編集' }).click()
  const dialog = page.getByRole('dialog', { name: '工程の編集' })
  const people = dialog.getByRole('group', { name: '担当者', exact: true })
  const assignments = dialog.getByRole('group', {
    name: '資源割当',
    exact: true,
  })
  const first = people.getByRole('checkbox', { name: '青木 太郎 (EMP-A)' })
  const second = people.getByRole('checkbox', { name: '青木 太郎 (EMP-B)' })
  await first.check()
  await expect(second).not.toBeChecked()
  await dialog.getByRole('button', { name: /責任者$/ }).click()
  await page.getByRole('option', { name: '青木 太郎 (EMP-B)' }).click()
  await assignments.getByRole('searchbox').fill('青木')
  const path = 'テスト会社 › 生産技術部 › 組立グループ › 第1セル › 青木 太郎'
  const choice = assignments.getByRole('checkbox', { name: path })
  await choice.check()
  await expect(assignments.getByRole('checkbox')).toHaveCount(2)
  const text = assignments.getByText(path, { exact: true })
  await expect(text).toBeInViewport()
  expect(
    await text.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return range.getClientRects().length
    }),
  ).toBe(1)
  const boxes = dialog.getByRole('checkbox')
  const dimensions = () =>
    boxes.evaluateAll((inputs) => [
      ...new Set(
        inputs.map((item) => {
          const { width, height } = item.getBoundingClientRect()
          return [width, height].join('x')
        }),
      ),
    ])
  expect(await dimensions()).toEqual(['17x17'])
  await page.screenshot({ path: folder + 'assignment-choices.png' })
  await page.setViewportSize({ width: 480, height: 800 })
  await choice.scrollIntoViewIfNeeded()
  expect(await dimensions()).toEqual(['17x17'])
  expect(
    await assignments.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true)
  await page.screenshot({ path: folder + 'assignment-narrow.png' })
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(
    page.getByText('担当者', { exact: true }).first().locator('+ dd'),
  ).toContainText('青木 太郎 (EMP-A)')
  await expect(
    page.getByText('責任者', { exact: true }).first().locator('+ dd'),
  ).toContainText('青木 太郎 (EMP-B)')
  await page.getByRole('button', { name: '工程の編集' }).click()
  await expect(first).toBeChecked()
  await expect(second).not.toBeChecked()
  await expect(choice).toBeChecked()
})
