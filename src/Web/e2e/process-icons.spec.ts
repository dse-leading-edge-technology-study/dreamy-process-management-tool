import { expect, test } from '@playwright/test'

test('工程種別の絵付き候補と全社の上書き設定を各画面に反映する', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const folder =
    '../../screenshots/' +
    new Date().toISOString().slice(0, 10) +
    '-process-icons'
  await page.setViewportSize({ width: 1440, height: 749 })
  const detail = '/projects/project-1/processes/process-1-3'
  await page.goto(detail)
  const standard = page.getByRole('img', { name: '作業', exact: true })
  await expect(standard).toHaveCSS('color', 'rgb(59, 130, 246)')
  await page.getByRole('button', { name: '工程の編集' }).click()
  const editor = page.getByRole('dialog', { name: '工程の編集' })
  await expect(editor.getByLabel('工程名')).toBeVisible()
  await expect(
    editor.getByRole('button', { name: /工程アイコン/ }),
  ).toHaveCount(0)
  await page.goto('/admin?kind=process-type')
  await page.getByRole('button', { name: '作業', exact: true }).click()
  const picker = page
    .getByRole('dialog')
    .getByRole('button', { name: /アイコン/ })
  await expect(page.getByRole('textbox', { name: /アイコン/ })).toHaveCount(0)
  await picker.press('Enter')
  await expect(
    page.getByRole('option', { name: '旗' }).locator('svg'),
  ).toBeVisible()
  await page.screenshot({ path: folder + '/options.png' })
  await page.keyboard.press('Escape')
  await expect(picker).toBeFocused()
  await picker.click()
  await page.getByRole('option', { name: '旗' }).click()
  await expect(picker).toContainText('旗')
  await page.getByRole('button', { name: '下書き保存' }).click()
  await expect(page.getByText('下書きを保存しました')).toBeVisible()
  await page.goto('/admin')
  await page.getByRole('button', { name: '工程アイコン' }).click()
  const company = page.getByRole('dialog', { name: '工程アイコン' })
  await company.getByRole('checkbox', { name: /上書き/ }).check()
  await company.getByLabel('アイコンの色の決め方').selectOption('icon')
  await company.getByRole('button', { name: /アイコン/ }).click()
  await page.getByRole('option', { name: '組立' }).click()
  await company.getByLabel('指定色').fill('#b34421')
  await page.screenshot({ path: folder + '/settings.png' })
  await company.getByRole('button', { name: '保存', exact: true }).click()
  await expect(company).toHaveCount(0)
  await page.goto(detail + '?edit=1')
  const choice = editor.getByRole('button', { name: /工程アイコン/ })
  await choice.click()
  await page.getByRole('option', { name: '組立' }).click()
  await editor.getByRole('button', { name: '保存', exact: true }).click()
  const selected = page.getByRole('img', {
    name: '作業（工程ごとに上書き：組立）',
  })
  await expect(selected).toHaveCSS('color', 'rgb(179, 68, 33)')
  for (const path of [
    '/projects/project-1/processes',
    '/my-work',
    '/alerts',
    '/projects/project-1/gantt',
  ]) {
    await page.goto(path)
    await expect(selected.first()).toHaveCSS('color', 'rgb(179, 68, 33)')
    await expect(selected.first()).toHaveAttribute(
      'title',
      '作業（工程ごとに上書き：組立）',
    )
    expect((await selected.first().boundingBox())?.width).toBe(16)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(1440)
    if (path.endsWith('/processes')) {
      const height = (
        await selected.first().locator('xpath=ancestor::tr').boundingBox()
      )?.height
      expect(height).toBe(
        (await standard.first().locator('xpath=ancestor::tr').boundingBox())
          ?.height,
      )
    }
  }
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1/processes')
  await expect(
    page
      .getByRole('img', { name: 'Work (process override: Assembly)' })
      .first(),
  ).toHaveCSS('color', 'rgb(179, 68, 33)')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1024)
  await page.screenshot({ path: folder + '/dark.png' })
  await page.goto(detail + '?edit=1')
  const englishEditor = page.getByRole('dialog', { name: 'Edit process' })
  await englishEditor.getByRole('button', { name: /Process icon/ }).click()
  await page.getByRole('option', { name: 'Use process type' }).click()
  await englishEditor.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('img', { name: 'Work', exact: true })).toHaveCSS(
    'color',
    'rgb(59, 130, 246)',
  )
})
