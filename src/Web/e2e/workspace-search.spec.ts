import { expect, test } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'

test('opens a process by partial code across projects, then offers it in history', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/alerts')
  const trigger = page.getByRole('button', { name: '全案件を検索' })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: '全案件を検索' })
  const input = dialog.getByRole('searchbox')
  await expect(input).toBeFocused()
  await input.fill('ｐＪ－２０２６－００４－３－２')
  const link = dialog.getByRole('link', { name: /PJ-2026-004-3-2 / })
  await expect(link).toHaveAttribute(
    'href',
    '/projects/project-4/processes/process-1x-3-2',
  )
  await expect(link).toContainText('西工場 搬送設備増設')
  await expect(dialog.getByRole('link')).toHaveCount(6)
  await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  await page.screenshot({ path: folder + 'workspace-search.png' })
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('region', { name: /^PJ-2026-004-3-2 / }),
  ).toBeVisible()
  await trigger.click()
  await expect(
    dialog
      .getByRole('region', { name: '最近開いた項目' })
      .getByRole('link')
      .first(),
  ).toHaveAttribute('href', '/projects/project-4/processes/process-1x-3-2')
  await input.fill('no-matching-process')
  await expect(dialog).toContainText('一致する項目がありません。')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test('keeps global search within the viewport and selects the matching resource in English', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const trigger = page.getByRole('button', { name: 'Search all projects' })
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Search all projects' })
  const input = dialog.getByRole('searchbox')
  await input.fill('2026')
  await expect(
    dialog.getByRole('region', { name: 'Projects' }).getByRole('link'),
  ).toHaveCount(4)
  const processes = dialog
    .getByRole('region', { name: 'Processes' })
    .getByRole('link')
  await expect(processes).toHaveCount(8)
  await dialog.getByRole('button', { name: 'Show more' }).click()
  await expect(processes).toHaveCount(16)
  await expect(processes.nth(8)).toBeFocused()
  await input.fill('Team')
  const target = dialog.getByRole('link', { name: /Team 2/ })
  await expect(target).toBeVisible()
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await page.screenshot({ path: folder + 'workspace-search-en.png' })
  await target.click()
  await expect(
    page.getByRole('button', { name: 'Team 2', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('TEAM-2', { exact: true })).toBeVisible()
  for (const width of [1280, 1024, 320]) {
    await page.setViewportSize({ width, height: 768 })
    await expect(trigger).toBeInViewport()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBe(0)
  }
})

test('changes process details within one project and goes back to the original process', async ({
  page,
}) => {
  await page.goto('/projects/project-4')
  const trigger = page.getByRole('button', { name: '全案件を検索' })
  const dialog = page.getByRole('dialog', { name: '全案件を検索' })
  for (const suffix of ['3-2-1', '3-2-2']) {
    await trigger.click()
    await dialog.getByRole('searchbox').fill('004-' + suffix)
    await dialog
      .getByRole('link', { name: new RegExp('PJ-2026-004-' + suffix) })
      .click()
    await expect(
      page.getByRole('region', { name: new RegExp('^PJ-2026-004-' + suffix) }),
    ).toBeVisible()
  }
  await page.goBack()
  await expect(
    page.getByRole('region', { name: /^PJ-2026-004-3-2-1 / }),
  ).toBeVisible()
  await expect(
    page.getByRole('region', { name: /^PJ-2026-004-3-2-2 / }),
  ).toHaveCount(0)
})
