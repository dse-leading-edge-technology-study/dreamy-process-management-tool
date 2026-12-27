import { expect, test, type Page } from '@playwright/test'
const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
const project = '/projects/project-1'
const afterMidnightInTokyo = new Date('2026-12-24T16:30:00Z')
const chart = (page: Page) =>
  page.getByRole('region', { name: 'ガント', exact: true }).last()
const marker = (page: Page) =>
  page.getByRole('img', { name: '本日 2026-12-25', exact: true })
async function centered(page: Page) {
  await expect(marker(page)).toBeInViewport()
  // A marker hidden under a sticky label is outside the visible date range.
  await expect
    .poll(() =>
      marker(page).evaluate((element) => {
        const box = element.getBoundingClientRect()
        const timeline = element.closest('[role=region]')!
        const frame = timeline.getBoundingClientRect()
        const left =
          parseFloat(
            getComputedStyle(timeline).getPropertyValue('--axis-left'),
          ) || 0
        return box.left >= frame.left + left && box.right <= frame.right
      }),
    )
    .toBe(true)
}
for (const [route, width] of [
  ['gantt', 1440],
  ['wbs', 1024],
] as const) {
  test(
    route + ' を開いた時点で利用者の今日が見え、矢印と本日へで往復できる',
    async ({ page }) => {
      test.setTimeout(55000)
      await page.setViewportSize({ width, height: 749 })
      await page.clock.setFixedTime(afterMidnightInTokyo)
      await page.goto(project + '/' + route)
      await centered(page)
      const timeline = chart(page)
      await expect
        .poll(() => timeline.evaluate((el) => el.scrollLeft))
        .toBeGreaterThan(0)
      await page.screenshot({ path: folder + 'today-' + route + '.png' })
      const earlier = page
        .getByRole('button', { name: /^左の期間を表示.*組立/ })
        .first()
      await expect(earlier).toBeInViewport()
      await earlier.focus()
      await earlier.press('Enter')
      const bar = timeline.getByRole('button', { name: /組立.*:.*–/ }).first()
      await expect(bar).toBeInViewport()
      await expect(bar).toBeFocused()
      await expect(earlier).toHaveCount(0)
      await page.screenshot({ path: folder + 'jump-' + route + '.png' })
      await page.getByRole('button', { name: '本日へ', exact: true }).click()
      await centered(page)
      await timeline.evaluate((el) => {
        el.scrollLeft = 0
      })
      const later = page
        .getByRole('button', { name: /^右の期間を表示.*引渡し/ })
        .first()
      // At 1024 × 749 the last WBS row is below the fold.
      await later.scrollIntoViewIfNeeded()
      await expect(later).toBeInViewport()
      await later.click()
      await expect(later).toHaveCount(0)
      if (route === 'wbs') {
        const milestone = timeline.getByRole('img', { name: /引渡し/ })
        await expect(milestone).toBeInViewport()
        await expect(milestone).toBeFocused()
      }
      await page.getByRole('button', { name: '本日へ', exact: true }).click()
      await centered(page)
    },
  )
}
test('案件期間外は最初の未完了工程へ移動し、WBS でも本日まで移動できる', async ({
  page,
}) => {
  test.setTimeout(55000)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.clock.setFixedTime(new Date('2027-04-10T00:00:00Z'))
  for (const route of ['gantt', 'wbs']) {
    await page.goto(project + '/' + route)
    const first = chart(page)
      .getByRole('button', { name: /設計.*:.*–/ })
      .first()
    await expect(first).toBeInViewport()
    await expect
      .poll(() => chart(page).evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0)
    await page.screenshot({ path: folder + 'outside-' + route + '.png' })
    await page.getByRole('button', { name: '本日へ', exact: true }).click()
    await expect(
      page.getByRole('img', { name: '本日 2027-04-10', exact: true }),
    ).toBeInViewport()
  }
})

test('start and previous dates are per-user settings and a dated link still opens at its own start', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.clock.setFixedTime(afterMidnightInTokyo)
  await page.goto('/settings')
  const choice = page.locator('select[name=ganttOpening]')
  await expect(choice).toHaveValue('today')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await choice.selectOption('start')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  const timeline = page
    .getByRole('region', { name: 'Timeline', exact: true })
    .last()
  const left = () => timeline.evaluate((el) => el.scrollLeft)
  const today = page.getByRole('img', { name: 'Today 2026-12-25' })
  await page.goto(project + '/gantt')
  // Seven lead-in days, 18 px per day at the default weekly scale.
  await expect.poll(left).toBe(126)
  await expect(today).not.toBeInViewport()
  await page.screenshot({ path: folder + 'start-gantt-en.png' })
  await page.goto('/settings')
  await expect(choice).toHaveValue('start')
  await choice.selectOption('previous')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.screenshot({ path: folder + 'last-settings-en.png' })
  await page.goto(project + '/gantt')
  await expect(today).toBeInViewport()
  await timeline.evaluate((el) => {
    el.scrollLeft = 1800
  })
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.entries(sessionStorage).some(
          ([key, value]) =>
            key.startsWith('timeline-date:') && value === '2027-01-06',
        ),
      ),
    )
    .toBe(true)
  await page.reload()
  await expect.poll(left).toBe(1800)
  await page.screenshot({ path: folder + 'last-gantt-en.png' })
  await page.goto(project + '/wbs')
  await expect(today).toBeInViewport()
  await page.screenshot({ path: folder + 'today-wbs-en.png' })
  await page.goto(project + '/gantt?from=2026-11-01&to=2027-03-26')
  await expect(
    timeline.getByRole('button', { name: /PJ-2026-001-3.*:.*–/ }).first(),
  ).toBeInViewport()
  await expect.poll(left).toBe(0)
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await expect(today).toBeInViewport()
  await expect(page).toHaveURL(/from=2026-12-18&to=2027-01-29/)
})

test('期間外で完了済みの2フェーズ62工程を飛ばし、次のページの未完了工程まで縦横に移動する', async ({
  page,
}) => {
  test.setTimeout(70000)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.clock.setFixedTime(new Date('2027-04-10T00:00:00Z'))
  await page.goto('/projects/project-4/processes')
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  const changed = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open('process-workspace-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('entities', 'readwrite')
          const store = tx.objectStore('entities')
          const read = store.index('resource').getAll('processes')
          let count = 0
          read.onsuccess = () => {
            for (const data of read.result) {
              const process = data.entity
              if (!/^process-1x-[12](-|$)/.test(process.id)) continue
              process.status = 'completed'
              process.progress = 100
              process.actualStartDate = process.startDate
              process.actualEndDate = process.endDate
              store.put(data)
              count++
            }
          }
          tx.oncomplete = () => {
            db.close()
            resolve(count)
          }
          tx.onabort = () => reject(tx.error)
        }
      }),
  )
  expect(changed).toBe(62)
  await page.goto('/projects/project-4/gantt')
  const timeline = chart(page)
  const ongoing = timeline.getByRole('button', {
    name: /^PJ-2026-004-3 .*:.*–/,
  })
  await expect(ongoing).toBeInViewport({ timeout: 20000 })
  await expect
    .poll(() => timeline.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(1500)
  await expect
    .poll(() => timeline.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0)
  await page.screenshot({ path: folder + 'late-page-gantt.png' })
})
