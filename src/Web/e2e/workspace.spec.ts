import { expect, test } from '@playwright/test'
import { join } from 'node:path'

test('gantt names fit inside or outside bars and task pane width survives reload', async ({
  page,
}) => {
  await page.goto('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
  const timeline = page.getByRole('region', { name: 'ガント', exact: true })
  await expect(timeline.locator('[data-outside]').first()).toBeVisible({
    timeout: 20000,
  })
  await page.setViewportSize({ width: 1440, height: 700 })
  const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const screenshotFolder = join(
    'screenshots',
    `${timestamp.slice(0, 8)}-${timestamp.slice(8)}-gantt-labels`,
  )
  // Month scale stretches a one-month period to the pane, so bars may all fit their names.
  let outsideLabels = 0
  for (const [scale, name] of [
    ['day', '日'],
    ['week', '週'],
    ['month', '月'],
  ]) {
    await page.getByLabel('表示単位', { exact: true }).click()
    await page.getByRole('option', { name, exact: true }).click()
    await expect
      .poll(async () =>
        timeline.locator('[data-outside]').evaluateAll((labels) =>
          labels.every((label) => {
            const text = label.getBoundingClientRect()
            const bar = label.closest('[data-status]')!.getBoundingClientRect()
            return (
              label.clientWidth >= label.scrollWidth &&
              (label.getAttribute('data-outside') === 'true'
                ? text.left >= bar.right
                : text.left >= bar.left && text.right <= bar.right + 1)
            )
          }),
        ),
      )
      .toBe(true)
    outsideLabels += await timeline.locator('[data-outside="true"]').count()
    const names = await timeline.locator('[data-outside]').allTextContents()
    expect(
      names.every((name) => !name.includes('PJ-') && !name.includes('%')),
    ).toBe(true)
    await page.screenshot({
      path: join(screenshotFolder, `01-${scale}.png`),
    })
  }
  expect(outsideLabels).toBeGreaterThan(0)
  const separator = timeline.getByRole('separator', { name: '工程列の幅' })
  const width = Number(await separator.getAttribute('aria-valuenow'))
  const box = (await separator.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2)
  await page.mouse.up()
  await expect(separator).toHaveAttribute('aria-valuenow', String(width + 120))
  // Reload only after the width preference has been saved.
  await expect(separator).not.toHaveAttribute('aria-disabled', 'true')
  await page.screenshot({
    path: join(screenshotFolder, '02-resized.png'),
  })
  await page.reload()
  await expect(
    timeline.getByRole('separator', { name: '工程列の幅' }),
  ).toHaveAttribute('aria-valuenow', String(width + 120))
  await page.screenshot({
    path: join(screenshotFolder, '03-reloaded.png'),
  })
  // The process type icon in the label pane also has role="img".
  const milestones = timeline.getByRole('img', { name: /^マイルストーン: / })
  await expect(milestones.first()).toBeVisible()
  const overlaps = await milestones.evaluateAll((points) =>
    points.some((milestone) => {
      const bar = milestone
        .closest('[data-has-milestones="true"]')!
        .querySelector('[data-status]')!
        .getBoundingClientRect()
      const point = milestone.getBoundingClientRect()
      return point.top < bar.bottom && point.bottom > bar.top
    }),
  )
  expect(overlaps).toBe(false)
  await timeline.getByRole('button', { name: 'ガントの表示列' }).click()
  const assignees = page
    .getByRole('menu', { name: 'ガントの表示列' })
    .getByRole('menuitemcheckbox', { name: '担当者', exact: true })
  // Wait for the pane width save, which keeps the items aria-disabled.
  await expect(assignees).not.toHaveAttribute('aria-disabled', 'true')
  await assignees.click()
  await expect(assignees).toHaveAttribute('aria-checked', 'true')
  await expect(assignees).not.toHaveAttribute('aria-disabled', 'true')
  await page.reload()
  await expect(timeline.getByText('担当者', { exact: true })).toBeVisible()
  await expect(
    timeline.getByRole('separator', { name: '工程列の幅' }),
  ).toHaveAttribute('aria-valuenow', String(width + 120))
  await page.screenshot({
    path: join(screenshotFolder, '04-columns-reloaded.png'),
  })
  const nameFits = await timeline
    .locator('[class*="labelColumns"] > span > button')
    .first()
    .evaluate((button) => {
      button.textContent = '長い工程名'.repeat(40)
      const cell = button.parentElement!.getBoundingClientRect()
      const name = button.getBoundingClientRect()
      return (
        name.right <= cell.right + 0.5 &&
        getComputedStyle(button).textOverflow === 'ellipsis'
      )
    })
  expect(nameFits).toBe(true)
})

test('project navigation preserves the selected project and opens planning views', async ({
  page,
}) => {
  await page.goto('/projects')
  await expect(
    page.getByRole('heading', { name: '案件一覧', exact: true }),
  ).toBeVisible()
  await page
    .getByRole('link', { name: '東工場 生産ライン更新' })
    .first()
    .click()
  await expect(page).toHaveURL(/\/projects\/[^/]+$/)
  const projectNavigation = page.getByRole('navigation', {
    name: '案件ナビゲーション',
  })
  await projectNavigation
    .getByRole('link', { name: 'WBS・簡易計画', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'WBS・簡易計画', exact: true }),
  ).toBeVisible()
  await projectNavigation
    .getByRole('link', { name: '工程一覧・ガント', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: '工程一覧・ガント' }),
  ).toBeVisible()
})

test('language and theme settings survive a reload', async ({ page }) => {
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('project context, unique navigation and headings stay consistent on direct links and project changes', async ({
  page,
}) => {
  await page.goto('/projects/project-1/gantt')
  const breadcrumb = page.getByRole('navigation', { name: 'パンくず' })
  await expect(breadcrumb).toContainText('東工場 生産ライン更新')
  const navigation = page.getByRole('navigation', {
    name: '案件ナビゲーション',
  })
  await expect(
    navigation.getByRole('link', { name: '工程一覧・ガント', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  await expect(
    page.getByRole('link', { name: 'ガント', exact: true }),
  ).toHaveCount(0)
  await expect(breadcrumb.getByRole('button')).toHaveCount(0)
  await breadcrumb.getByRole('link', { name: '案件一覧' }).click()
  await page.getByRole('link', { name: '西工場 搬送設備増設' }).first().click()
  await expect(page).toHaveURL(/\/projects\/project-4$/)
  await expect(breadcrumb).toContainText('西工場 搬送設備増設')
  const labels = await navigation.getByRole('link').allTextContents()
  for (const label of labels) {
    await navigation.getByRole('link', { name: label, exact: true }).click()
    await expect(
      page.getByRole('main').getByRole('heading', { level: 1 }),
    ).toHaveText(label)
    // The breadcrumb intentionally repeats the project list link from the side menu.
    const duplicates = await page.locator('a[href]').evaluateAll((links) => {
      const hrefs = links
        .filter(
          (link) =>
            !(
              link.closest('nav[aria-label="パンくず"]') &&
              link.getAttribute('href') === '/projects'
            ),
        )
        .map((link) => ({
          href: link.getAttribute('href')!,
          table: link.closest('table')?.caption?.textContent,
        }))
        .filter(({ href }) => href !== '#main-content')
      // A late process must remain reachable from both the process list and
      // Needs attention. Repeated links within either list are still errors.
      return hrefs.filter(({ href, table }, index) =>
        hrefs.slice(0, index).some((previous) => {
          if (href !== previous.href) return false
          const sections = new Set([table, previous.table])
          return !(
            /^\/projects\/[^/]+\/processes\/[^/]+$/.test(href) &&
            sections.has('工程一覧') &&
            sections.has('要確認')
          )
        }),
      )
    })
    expect(duplicates).toEqual([])
  }
  await page.getByRole('link', { name: '取込・出力', exact: true }).click()
  await expect(page).toHaveURL(/\/jobs\?projectId=project-4$/)
  await expect(breadcrumb).toContainText('西工場 搬送設備増設')
  const projectFilter = page
    .getByRole('main')
    .getByRole('button', { name: /案件/ })
  await expect(projectFilter).toContainText('西工場 搬送設備増設')
  await expect(breadcrumb.getByRole('button')).toHaveCount(0)
})

test('the import/export project filter changes the project context', async ({
  page,
}) => {
  await page.goto('/jobs?projectId=project-4')
  const breadcrumb = page.getByRole('navigation', { name: 'パンくず' })
  await expect(breadcrumb).toContainText(
    '案件一覧›西工場 搬送設備増設›取込・出力',
  )
  const projectFilter = page
    .getByRole('main')
    .getByRole('button', { name: /案件/ })
  await projectFilter.click()
  await page.getByRole('option', { name: '東工場 生産ライン更新' }).click()
  await page.getByRole('button', { name: '絞り込む', exact: true }).click()
  await expect(page).toHaveURL(/[?&]projectId=project-1(&|$)/)
  await expect(breadcrumb).toContainText(
    '案件一覧›東工場 生産ライン更新›取込・出力',
  )
  await expect(projectFilter).toContainText('東工場 生産ライン更新')
  await expect(
    page
      .getByRole('complementary')
      .getByRole('link', { name: '取込・出力', exact: true }),
  ).toHaveAttribute('href', '/jobs?projectId=project-1')
})

test('project tabs and My Work tabs share one tab style with the underline on the strip edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/projects/project-1/wbs')
  const bar = page
    .getByRole('navigation', { name: '案件ナビゲーション' })
    .locator('..')
  const projectTab = page
    .getByRole('navigation', { name: '案件ナビゲーション' })
    .getByRole('link', { name: 'WBS・簡易計画', exact: true })
  await expect(projectTab).toHaveAttribute('aria-current', 'page')
  const measure = (tab: typeof projectTab) =>
    tab.evaluate((element) => {
      const style = getComputedStyle(element)
      const box = element.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(element)
      return {
        height: box.height,
        extraWidth: box.width - range.getBoundingClientRect().width,
        bottom: box.bottom,
        underline: style.borderBottomWidth,
        color: style.borderBottomColor,
        paddingInline: [style.paddingLeft, style.paddingRight],
      }
    })
  const project = await measure(projectTab)
  const barBox = (await bar.boundingBox())!
  expect(project.height).toBeGreaterThanOrEqual(32)
  expect(project.extraWidth).toBeGreaterThanOrEqual(24)
  expect(project.underline).toBe('3px')
  expect(Math.abs(barBox.y + barBox.height - project.bottom)).toBeLessThan(1)
  await expect(
    page.getByText('東工場 生産ライン更新', { exact: true }),
  ).toHaveCount(1)

  await page.goto('/my-work')
  const myWorkTab = page.getByRole('tab', { name: '担当工程' })
  await expect(myWorkTab).toHaveAttribute('aria-selected', 'true')
  const myWork = await measure(myWorkTab)
  expect(myWork.underline).toBe(project.underline)
  expect(myWork.color).toBe(project.color)
  expect(myWork.paddingInline).toEqual(project.paddingInline)
  expect(myWork.height).toBeGreaterThanOrEqual(32)
  const filter = page
    .getByRole('group', { name: '絞り込み' })
    .getByRole('button', { name: '未完了すべて' })
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(filter).toHaveCSS('border-bottom-width', '1px')
  await expect(filter.locator('svg')).toHaveCount(1)
  const primary = await page.evaluate(() => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--primary)'
    document.body.append(probe)
    const color = getComputedStyle(probe).color
    probe.remove()
    return color
  })
  await expect(filter).toHaveCSS('border-bottom-color', primary)
  const other = page
    .getByRole('group', { name: '絞り込み' })
    .getByRole('button', { name: '今日' })
  await expect(other.locator('svg')).toHaveCount(0)
})

test('product screens do not contain implementation or demo explanations', async ({
  page,
}) => {
  for (const route of [
    '/projects',
    '/my-work',
    '/alerts',
    '/jobs',
    '/approvals',
    '/settings',
  ]) {
    await page.goto(route)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText(
      /デモデータ|ダミーデータ|基本設計|設計書|合意事項|スタブ|demo data|dummy data/i,
    )
  }
})

test('scrolled Gantt axis labels stay hidden below the corner header', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-1/gantt?from=2026-01-01&to=2027-12-31')
  const timeline = page.getByRole('region', { name: 'ガント', exact: true })
  await expect(timeline.locator('[data-selected]').first()).toBeVisible({
    timeout: 20000,
  })
  for (const name of ['日', '週', '月']) {
    await page.getByRole('button', { name: /表示単位/ }).click()
    await page.getByRole('option', { name, exact: true }).click()
    await expect(
      page.getByRole('button', { name: `${name} 表示単位` }),
    ).toBeVisible()
    if (name === '日') {
      const dayText = timeline.locator('[class*="axisDay"] > span')
      await expect(dayText.first()).toBeVisible()
      // Both lines of each day cell must fit above the axis bottom border.
      expect(
        await timeline.evaluate((element) => {
          const axis = element.querySelector<HTMLElement>('[class*="axis"]')!
          const contentBottom =
            axis.getBoundingClientRect().top +
            axis.clientTop +
            axis.clientHeight
          return [
            ...element.querySelectorAll('[class*="axisDay"] > span'),
          ].flatMap((span) => {
            const text = span.getBoundingClientRect()
            const cell = span.parentElement!.getBoundingClientRect()
            return text.top >= cell.top - 0.01 &&
              text.bottom <= cell.bottom + 0.01 &&
              cell.bottom <= contentBottom + 0.01
              ? []
              : [`${span.textContent}:${text.top}-${text.bottom}`]
          })
        }),
      ).toEqual([])
    }
    await expect
      .poll(() =>
        timeline.evaluate((element) => {
          element.scrollLeft = element.scrollWidth
          return element.scrollLeft
        }),
      )
      .toBeGreaterThan(0)
    // Wait until scrolled axis cells are rendered under the corner header.
    await expect
      .poll(() =>
        timeline.evaluate((element) => {
          const corner = element.querySelector('[class*="corner"]')!
          const { left, right, bottom } = corner.getBoundingClientRect()
          return [
            ...element.querySelectorAll(
              '[class*="axisDay"], [class*="axisPeriod"]',
            ),
          ].some((cell) => {
            const box = cell.getBoundingClientRect()
            return (
              box.left < right && box.right > left && box.bottom >= bottom - 0.5
            )
          })
        }),
      )
      .toBe(true)
    expect(
      await timeline.evaluate((element) => {
        const corner = element.querySelector('[class*="corner"]')!
        const axis = corner.parentElement!
        const { left, right, bottom } = corner.getBoundingClientRect()
        const axisBottom = axis.getBoundingClientRect().bottom
        const leaks: string[] = []
        for (let y = bottom + 0.5; y < axisBottom + 3; y += 1)
          for (let x = left + 1; x < right; x += 2) {
            const hit = document.elementFromPoint(x, y)
            if (hit && axis.contains(hit) && hit !== axis)
              leaks.push(`${x},${y}:${hit.textContent}`)
          }
        return leaks
      }),
    ).toEqual([])
  }
})
