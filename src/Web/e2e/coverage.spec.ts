import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'

const now = new Date()
const pad = (value: number) => String(value).padStart(2, '0')
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
const screenshotRoot = path.resolve(
  process.cwd(),
  '..',
  '..',
  'screenshots',
  `${stamp}-page-coverage`,
)

const routes = [
  '/projects',
  '/projects/project-1',
  '/my-work',
  '/projects/project-1/wbs',
  '/projects/project-1/processes',
  '/projects/project-1/gantt',
  '/projects/project-1/processes/process-1-5',
  '/cross-projects/gantt?projects=project-1,project-2',
  '/projects/project-1/generation',
  '/projects/project-1/capacity',
  '/alerts',
  '/jobs',
  '/admin/integrations',
  '/admin',
  '/approvals',
  '/projects/project-1/versions',
  '/settings',
  '/sign-in',
]

for (const [index, route] of routes.entries()) {
  test(`opens ${route} without a rendering failure`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(route)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(
      page.getByRole('main').getByRole('heading').first(),
    ).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText(
      /ページを開けませんでした|ページが見つかりません|Unable to open this page|Page not found/,
    )
    await expect(page.getByRole('main')).not.toContainText(
      /デモデータ|ダミーデータ|基本設計|設計書|合意事項|demo data|dummy data/i,
    )
    await mkdir(screenshotRoot, { recursive: true })
    await page.screenshot({
      path: path.join(screenshotRoot, `${pad(index + 1)}-page.png`),
    })
    expect(errors).toEqual([])
  })
}
