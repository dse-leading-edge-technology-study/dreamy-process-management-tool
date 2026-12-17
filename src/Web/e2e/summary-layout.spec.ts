import { expect, test, type Page } from '@playwright/test'

for (const viewport of [
  { width: 1440, height: 749 },
  { width: 1024, height: 768 },
])
  for (const english of [false, true])
    test(`summary process values fit on one line at ${viewport.width}px (${english ? 'en/dark' : 'ja/light'})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await page.goto('/projects/project-1')
      await expect(page.getByRole('table', { name: '工程一覧' })).toBeVisible({
        timeout: 20000,
      })
      await page.getByRole('button', { name: '表示項目・警告' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('工程の表示階層').selectOption('0')
      await dialog.getByRole('button', { name: '保存', exact: true }).click()
      await expect(dialog).toBeHidden()

      const longName = '長い工程名 Long process name '.repeat(20).trim()
      await page.evaluate(
        (name) =>
          new Promise<void>((resolve, reject) => {
            const request = indexedDB.open('process-workspace-v1')
            request.onerror = () => reject(request.error)
            request.onsuccess = () => {
              const db = request.result
              const transaction = db.transaction('entities', 'readwrite')
              const entities = transaction.objectStore('entities')
              const read = entities.get('processes:process-1-2')
              read.onsuccess = () => {
                Object.assign(read.result.entity, {
                  names: { ja: name, en: name },
                  status: 'completed',
                  startDate: '2026-11-06',
                  endDate: '2026-11-09',
                  actualStartDate: '2026-11-07',
                  actualEndDate: '2026-11-16',
                  progress: 100,
                })
                entities.put(read.result)
              }
              transaction.oncomplete = () => {
                db.close()
                resolve()
              }
              transaction.onerror = () => reject(transaction.error)
            }
          }),
        longName,
      )
      if (english) {
        await page.goto('/settings')
        await page.getByLabel('言語', { exact: true }).selectOption('en')
        await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
        await page.getByRole('button', { name: '保存', exact: true }).click()
        await expect(
          page.getByRole('heading', { name: 'Settings' }),
        ).toBeVisible()
        await page.goto('/projects/project-1')
      } else {
        await page.reload()
      }

      const table = page.getByRole('table', {
        name: english ? 'Processes' : '工程一覧',
        exact: true,
      })
      const link = page.getByRole('link', { name: longName, exact: true })
      await expect(link).toBeVisible({ timeout: 20000 })
      const row = table.getByRole('row').filter({ has: link })
      const cells = row.getByRole('cell')
      await expect(cells).toHaveText([
        longName,
        '2026-11-06',
        '2026-11-09',
        '2026-11-07',
        '2026-11-16',
        '100.0%',
        english ? '7 days' : '7 日',
      ])
      const layouts = await cells.evaluateAll((cells) =>
        cells.slice(1).map((cell) => {
          const text = document.createRange()
          text.selectNodeContents(cell)
          const lineCount = text.getClientRects().length
          const { left, right } = text.getBoundingClientRect()
          const bounds = cell.getBoundingClientRect()
          return {
            lineCount,
            fits:
              left >= Math.max(0, bounds.left) &&
              right <= Math.min(window.innerWidth, bounds.right),
          }
        }),
      )
      for (const layout of layouts)
        expect(layout).toEqual({ lineCount: 1, fits: true })

      const root = table.locator('a[href$="/processes/process-1-1"]')
      const left = async (element: typeof link) =>
        element.evaluate((node) => node.getBoundingClientRect().left)
      expect((await left(link)) - (await left(root))).toBe(16)
      await expect(link).toHaveCSS('text-overflow', 'ellipsis')
      expect(await link.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
        true,
      )
      await link.focus()
      await expect(page.getByRole('tooltip')).toHaveText(longName)
    })

test('summary actions remain visible and reachable with a long project name at 1024px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1')
  await expect(page.getByRole('button', { name: 'PDF 出力' })).toBeVisible({
    timeout: 20000,
  })
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('process-workspace-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const transaction = request.result.transaction(
            'entities',
            'readwrite',
          )
          const entities = transaction.objectStore('entities')
          const read = entities.get('projects:project-1')
          read.onsuccess = () => {
            read.result.entity.names.ja = '長い案件名'.repeat(20)
            entities.put(read.result)
          }
          transaction.oncomplete = () => {
            request.result.close()
            resolve()
          }
          transaction.onerror = () => reject(transaction.error)
        }
      }),
  )
  await page.reload()
  const actions = ['表示項目・警告', 'PDF 出力', 'Excel 出力']
  for (const name of actions) {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeEnabled({ timeout: 20000 })
    const bounds = await button.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1024)
    await button.focus()
    await expect(button).toBeFocused()
    await expect(button).toBeInViewport({ ratio: 1 })
  }
  await page.getByRole('button', { name: actions[0] }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: actions[0] })).toBeFocused()

  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects/project-1')
  for (const name of ['Indicators / alerts', 'Export PDF', 'Export Excel']) {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeEnabled({ timeout: 20000 })
    const bounds = await button.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1024)
    await button.focus()
    await expect(button).toBeInViewport({ ratio: 1 })
  }
})

async function publishProjectAttributes(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('process-workspace-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const transaction = request.result.transaction(
            'entities',
            'readwrite',
          )
          const entities = transaction.objectStore('entities')
          const update = (key: string, change: (entity: never) => void) => {
            const read = entities.get(key)
            read.onsuccess = () => {
              change(read.result.entity)
              entities.put(read.result)
            }
          }
          update(
            'masters:master-attribute',
            (master: { definitions: unknown[] }) => {
              master.definitions.push(
                {
                  id: 'customerName',
                  names: { ja: '顧客', en: 'Customer' },
                  type: 'text',
                  target: 'project',
                  required: false,
                  editable: true,
                  searchable: true,
                  defaultValue: null,
                },
                {
                  id: 'contractAmount',
                  names: { ja: '契約金額', en: 'Contract amount' },
                  type: 'number',
                  target: 'project',
                  unit: '千円',
                  required: false,
                  editable: true,
                  searchable: false,
                  precision: 0,
                  defaultValue: null,
                },
              )
            },
          )
          update(
            'projects:project-1',
            (project: { attributes?: Record<string, unknown> }) => {
              project.attributes = {
                ...project.attributes,
                customerName: '東工業株式会社',
                contractAmount: 12500,
              }
            },
          )
          transaction.oncomplete = () => {
            request.result.close()
            resolve()
          }
          transaction.onerror = () => reject(transaction.error)
        }
      }),
  )
}

for (const viewport of [
  { width: 1440, height: 749 },
  { width: 1024, height: 768 },
])
  for (const withAttributes of [false, true])
    test(`summary cards fit without wide gaps at ${viewport.width}px${withAttributes ? ' with project attributes' : ''}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await page.goto('/projects/project-1')
      const indicatorsHeading = page.getByRole('heading', {
        name: '指標',
        level: 2,
        exact: true,
      })
      await expect(indicatorsHeading).toBeVisible({ timeout: 20000 })
      // This layout checks the compact dashboard without the optional lists.
      await page.getByRole('button', { name: '表示項目・警告' }).click()
      const settings = page.getByRole('dialog')
      for (const name of ['受注情報を表示', '引合情報を表示', '工程一覧を表示'])
        await settings.getByRole('checkbox', { name, exact: true }).uncheck()
      await settings.getByRole('button', { name: '保存', exact: true }).click()
      await expect(settings).toBeHidden()
      if (withAttributes) {
        await publishProjectAttributes(page)
        await page.reload()
        await expect(page.getByText('東工業株式会社')).toBeVisible({
          timeout: 20000,
        })
        await expect(page.getByText('12,500')).toBeVisible()
      }
      const cards = await page.evaluate(() =>
        [...document.querySelectorAll('main section')].map((section) => {
          const box = section.getBoundingClientRect()
          const padding = parseFloat(getComputedStyle(section).paddingRight)
          const contentRight = [
            ...section.querySelectorAll('dl > div, table, p'),
          ]
            .map((element) => element.getBoundingClientRect().right)
            .reduce((right, value) => Math.max(right, value), box.left)
          return {
            title: section.querySelector('h2')?.textContent,
            top: box.top,
            left: box.left,
            right: box.right,
            bottom: box.bottom,
            gap: box.right - padding - contentRight,
          }
        }),
      )
      expect(
        cards.map((card) => card.title).filter((title) => title !== '案件属性'),
      ).toEqual(['指標', '要確認', 'マイルストーン', '課題'])
      const card = (title: string) =>
        cards.find((item) => item.title === title)!
      const [indicators, warnings] = [card('指標'), card('要確認')]
      expect(indicators.top).toBe(warnings.top)
      expect(indicators.right).toBeLessThan(warnings.right)
      for (const card of cards)
        expect(card.bottom).toBeLessThanOrEqual(viewport.height)
      const warningTable = page.getByRole('table', { name: '要確認' })
      await expect(warningTable).toBeVisible()
      const caption = await warningTable
        .locator('caption')
        .evaluate((element) => element.getBoundingClientRect())
      expect(caption.width).toBeLessThanOrEqual(1)
      expect(caption.height).toBeLessThanOrEqual(1)
      const headers = await page
        .locator('main section > header')
        .evaluateAll((elements) =>
          elements.map((element) => ({
            header: element.getBoundingClientRect().height,
            heading: element.querySelector('h2')!.getBoundingClientRect()
              .height,
            button:
              element.querySelector('button')?.getBoundingClientRect().height ??
              null,
          })),
        )
      for (const { header, heading, button } of headers) {
        expect(header).toBeLessThanOrEqual(Math.ceil(heading))
        if (button !== null) expect(button).toBeGreaterThanOrEqual(32)
      }
      for (const card of [indicators, warnings]) {
        expect(card.gap).toBeGreaterThanOrEqual(-1)
        expect(card.gap).toBeLessThan(200)
      }
      const attributes = cards.find((item) => item.title === '案件属性')
      if (!withAttributes) {
        expect(attributes).toBeUndefined()
        return
      }
      expect(attributes).toBeDefined()
      expect(attributes!.left).toBe(indicators.left)
      expect(attributes!.top).toBeGreaterThan(indicators.bottom)
      expect(attributes!.right).toBeLessThan(warnings.left)
    })

test('summary names stay 16px apart across three levels at minimum width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-4')
  await page.getByRole('button', { name: '表示項目・警告' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('工程の表示階層').selectOption('0')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toBeHidden()
  const table = page.getByRole('table', { name: '工程一覧' })
  const resizer = table.getByRole('separator').first()
  await resizer.press('Home')
  const positions = await table
    .locator('tbody a')
    .evaluateAll((links) =>
      links.slice(0, 3).map((link) => link.getBoundingClientRect().left),
    )
  expect(positions).toEqual([
    positions[0],
    positions[0] + 16,
    positions[0] + 32,
  ])
})
