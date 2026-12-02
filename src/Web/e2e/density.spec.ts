import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'

function screenshotFolder(name: string) {
  const digits = new Date().toISOString().replace(/\D/g, '')
  const stamp = `${digits.slice(0, 8)}-${digits.slice(8, 14)}`
  return path.resolve(
    process.cwd(),
    '..',
    '..',
    'screenshots',
    `${stamp}-${name}`,
  )
}

test('compact Gantt density shows twelve rows at 1440x700', async ({ page }) => {
  const folder = screenshotFolder('gantt-density')
  await mkdir(folder, { recursive: true })
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-4/gantt?from=2026-11-01&to=2026-11-30')
  await expect(page.getByRole('heading', { name: '工程一覧・ガント' })).toBeVisible()
  await expect(
    page.locator('[class*="viewport"] [data-selected]').first(),
  ).toBeVisible()
  await page.screenshot({ path: path.join(folder, '01-gantt-density.png') })

  const visibleRows = await page.evaluate(() => {
    const firstRow = document.querySelector<HTMLElement>(
      '[class*="viewport"] [data-selected]',
    )
    const viewport = firstRow?.closest<HTMLElement>('[class*="viewport"]')
    const axis = viewport?.querySelector<HTMLElement>('[class*="axis"]')
    if (!viewport || !axis) return 0
    const top = axis.getBoundingClientRect().bottom
    const bottom = Math.min(
      viewport.getBoundingClientRect().bottom,
      window.innerHeight,
    )
    return [
      ...viewport.querySelectorAll<HTMLElement>('[data-selected]'),
    ].filter((row) => {
      const bounds = row.getBoundingClientRect()
      return bounds.top >= top - 1 && bounds.bottom <= bottom + 1
    }).length
  })
  expect(visibleRows).toBeGreaterThanOrEqual(12)
})

test('WBS date columns have enough width and do not wrap', async ({ page }) => {
  const folder = screenshotFolder('wbs-date-width')
  await mkdir(folder, { recursive: true })
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-1/wbs')
  await expect(page.getByRole('columnheader', { name: '開始日' })).toBeVisible()
  await expect(page.getByRole('row').nth(1)).toBeVisible()
  await page.screenshot({ path: path.join(folder, '01-wbs-date-column.png') })
  const dateColumn = await page.evaluate(() => {
    const table = [...document.querySelectorAll('table')].find((candidate) =>
      [...candidate.querySelectorAll('th')].some(
        (header) => header.textContent?.trim() === '開始日',
      ),
    )
    if (!table) return null
    const index = [...table.querySelectorAll('th')].findIndex(
      (header) => header.textContent?.trim() === '開始日',
    )
    const cell = table.querySelector('tbody tr')?.cells[index]
    if (!cell) return null
    return {
      whiteSpace: getComputedStyle(cell).whiteSpace,
      width: cell.getBoundingClientRect().width,
    }
  })
  expect(dateColumn?.whiteSpace).toBe('nowrap')
  expect(dateColumn?.width).toBeGreaterThanOrEqual(100)
})
