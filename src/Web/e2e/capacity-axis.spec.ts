import { expect, test, type Locator, type Page } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'

// Prepare an isolated 100-project workspace. A worker has a 2h assignment,
// another resource gets 96 half-hour tasks. Both have an 8h working day.
async function prepare(page: Page) {
  await page.clock.setFixedTime(new Date('2027-01-18T03:00:00Z'))
  await page.goto('/projects')
  await expect(
    page.getByText('東工場 生産ライン更新', { exact: true }).first(),
  ).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('process-workspace-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('entities', 'readwrite')
          tx.onabort = () => reject(tx.error)
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          const store = tx.objectStore('entities')
          const date = '2027-01-18'
          const resource = store.get('resources:resource-2')
          resource.onsuccess = () => {
            const row = resource.result
            store.put({
              ...row,
              entity: { ...row.entity, projectId: null, capacity: 8 },
            })
          }
          const project = store.get('projects:project-1')
          project.onsuccess = () => {
            for (let n = 5; n <= 100; n++) {
              const id = 'project-' + n
              const code = 'TEST-' + n
              store.put({
                key: 'projects:' + id,
                resource: 'projects',
                entity: {
                  ...project.result.entity,
                  id,
                  code,
                  name: code,
                  names: { ja: code, en: code },
                },
              })
            }
          }
          const task = store.get('processes:process-1-3')
          task.onsuccess = () => {
            const row = task.result
            const base = {
              ...row.entity,
              startDate: date,
              endDate: date,
              wbsId: null,
              parentId: null,
              dependencies: [],
            }
            store.put({ ...row, entity: { ...base, effort: 2 } })
            for (let n = 5; n <= 100; n++) {
              const id = 'extra-' + n
              store.put({
                key: 'processes:' + id,
                resource: 'processes',
                entity: {
                  ...base,
                  id,
                  code: id,
                  projectId: 'project-' + n,
                  resourceIds: ['resource-2'],
                  effort: 0.5,
                },
              })
            }
          }
        }
      }),
  )
}

// Measure actual solid bar pixels, omitting edges partially covered by the grid.
async function barHeight(target: Locator) {
  return target.evaluate((element) => {
    const chart = element as HTMLCanvasElement
    if (!chart.width || !chart.height) return 0
    const swatch = document.createElement('canvas').getContext('2d')!
    swatch.fillStyle = getComputedStyle(chart)
      .getPropertyValue('--primary')
      .trim()
    swatch.fillRect(0, 0, 1, 1)
    const rgb = swatch.getImageData(0, 0, 1, 1).data
    const data = chart
      .getContext('2d')!
      .getImageData(0, 0, chart.width, chart.height).data
    let height = 0
    for (let x = 0; x < chart.width; x++) {
      let run = 0
      for (let y = 0; y < chart.height; y++) {
        const i = (y * chart.width + x) * 4
        if (
          data[i] === rgb[0] &&
          data[i + 1] === rgb[1] &&
          data[i + 2] === rgb[2] &&
          data[i + 3] === 255
        )
          run++
        else run = 0
        height = Math.max(height, run)
      }
    }
    return height / window.devicePixelRatio
  })
}

test('100案件の負荷でも2時間の棒が読め、個人設定の共通軸は表示対象だけで決まる', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1440, height: 749 })
  await prepare(page)
  await page.goto('/capacity')
  const worker = page.getByRole('img', { name: /作業班 1 · 計画工数/ })
  const larger = page.getByRole('img', { name: /作業班 2 · 計画工数/ })
  await expect(worker).toBeInViewport()
  await expect(larger).toBeInViewport()
  await expect.poll(() => barHeight(worker)).toBeGreaterThanOrEqual(8)
  await expect.poll(() => barHeight(larger)).toBeGreaterThan(20)
  const height = await barHeight(worker)
  await page.screenshot({ path: folder + 'capacity-axis-resource.png' })
  await page.goto('/settings')
  const axis = page.getByLabel('グラフの縦軸')
  await expect(axis).toHaveValue('resource')
  await axis.selectOption({ label: '全資源で共通' })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('保存しました', { exact: true })).toBeVisible()
  await page.reload()
  await expect(axis).toHaveValue('shared')
  await axis.scrollIntoViewIfNeeded()
  await page.screenshot({ path: folder + 'capacity-axis-setting.png' })
  await page.goto('/capacity')
  await expect(worker).toBeInViewport()
  await expect.poll(() => barHeight(larger)).toBeGreaterThan(20)
  const shared = await barHeight(worker)
  expect(shared).toBeGreaterThan(0)
  expect(shared).toBeLessThan(height / 2)
  await page.screenshot({ path: folder + 'capacity-axis-shared.png' })
  await page.goto('/capacity?selected=resource-1')
  await expect(larger).toHaveCount(0)
  await expect.poll(() => barHeight(worker)).toBeGreaterThanOrEqual(8)
  console.log('2h bar, resource and shared (px)', height, shared)
})

test('the axis preference remains accessible in dark mode and applies to ratio charts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await prepare(page)
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByLabel('グラフ形式').selectOption('ratio')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const axis = page.getByLabel('Vertical axis')
  await expect(axis).toHaveValue('resource')
  await expect(axis.locator('option:checked')).toHaveText('Per resource')
  await page.goto('/capacity')
  await expect(
    page.getByRole('img', { name: /Team 1 · Load ratio/ }),
  ).toBeInViewport()
  await expect(
    page.getByRole('img', { name: /Team 2 · Load ratio/ }),
  ).toBeInViewport()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const chart = page.getByRole('img', { name: /Team 1 · Load ratio/ })
  // The first 40 pixels contain the vertical axis label and tick marks.
  await expect
    .poll(() =>
      chart.evaluate((element) => {
        const canvas = element as HTMLCanvasElement
        const pixels = canvas
          .getContext('2d')!
          .getImageData(0, 0, 40, canvas.height).data
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            pixels[i] > 145 &&
            pixels[i + 1] > 160 &&
            pixels[i + 2] > 180 &&
            pixels[i + 3] > 160
          )
            return true
        }
        return false
      }),
    )
    .toBe(true)
  await page.screenshot({ path: folder + 'capacity-axis-ratio-en.png' })
})
