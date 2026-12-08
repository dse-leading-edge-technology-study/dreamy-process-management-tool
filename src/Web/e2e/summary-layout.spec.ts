import { expect, test, type Page } from '@playwright/test'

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
                  id: 'customer',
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
                customer: '東工業株式会社',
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
