import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

function recorder(page: Page, info: TestInfo) {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  const folder = path.resolve(
    process.cwd(),
    '..',
    '..',
    'screenshots',
    `${stamp}-presentation-${info.parallelIndex}`,
  )
  let index = 0
  return async (name: string) => {
    await mkdir(folder, { recursive: true })
    await page.screenshot({
      path: path.join(folder, `${pad(++index)}-${name}.png`),
    })
  }
}

async function assertTextContrast(page: Page) {
  const ratios = await page.evaluate(() => {
    const styles = getComputedStyle(document.documentElement)
    function luminance(value: string) {
      const hex = value.slice(1)
      const normalized =
        hex.length === 3
          ? [...hex].map((character) => character.repeat(2)).join('')
          : hex
      const channels = value.startsWith('#')
        ? [0, 2, 4].map((offset) =>
            Number.parseInt(normalized.slice(offset, offset + 2), 16),
          )
        : value
            .match(/[\d.]+/g)
            ?.slice(0, 3)
            .map(Number)
      if (!channels || channels.length !== 3) {
        throw new Error(`Unsupported rendered color: ${value}`)
      }
      return channels.reduce((result, channel, index) => {
        const normalizedChannel = channel / 255
        const linear =
          normalizedChannel <= 0.04045
            ? normalizedChannel / 12.92
            : ((normalizedChannel + 0.055) / 1.055) ** 2.4
        return result + linear * [0.2126, 0.7152, 0.0722][index]!
      }, 0)
    }
    return ['--text', '--muted', '--primary'].flatMap((foreground) =>
      ['--surface', '--bg'].map((background) => {
        const first = luminance(styles.getPropertyValue(foreground).trim())
        const second = luminance(styles.getPropertyValue(background).trim())
        return {
          pair: `${foreground} on ${background}`,
          ratio:
            (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05),
        }
      }),
    )
  })
  for (const { pair, ratio } of ratios) {
    expect(ratio, pair).toBeGreaterThanOrEqual(4.5)
  }
}

test('saved English date preferences and both themes remain usable on desktop and tablet', async ({
  page,
}, info) => {
  const shot = recorder(page, info)
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('日付形式', { exact: true }).selectOption('dd/MM/yyyy')
  await page
    .getByLabel('タイムゾーン', { exact: true })
    .selectOption('America/New_York')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.goto('/projects/project-1/processes')
  await expect(
    page.getByRole('cell', { name: '18/11/2026', exact: true }).first(),
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('cell', { name: '18/11/2026', exact: true }).first(),
  ).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await page.goto('/settings')
      await page.getByLabel('Theme', { exact: true }).selectOption('light')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    }
    for (const width of [1920, 1024]) {
      await page.setViewportSize({ width, height: width === 1920 ? 1080 : 768 })
      for (const [index, route] of [
        '/projects/project-1/processes',
        '/projects/project-1/wbs',
        '/admin',
        '/jobs',
      ].entries()) {
        await page.goto(route)
        await expect(
          page.getByRole('main').getByRole('heading').first(),
        ).toBeVisible()
        await assertTextContrast(page)
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
            ),
          )
          .toBeLessThanOrEqual(0)
        await shot(`${theme}-${width}-page-${index + 1}`)
      }
    }
  }
})

test('system theme follows media changes while an explicit theme does not', async ({
  page,
}, info) => {
  const shot = recorder(page, info)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/settings')
  await expect(page.getByLabel('テーマ', { exact: true })).toHaveValue('system')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await shot('system-light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await shot('system-dark')
  await page.getByLabel('テーマ', { exact: true }).selectOption('light')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'light' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await shot('explicit-light')
})

test('file inputs use the standard control height in each density', async ({
  page,
}, info) => {
  const shot = recorder(page, info)
  const tokens = await readFile('src/shared/styles/tokens.css', 'utf8')
  const global = (
    await readFile('src/shared/styles/global.css', 'utf8')
  ).replace(/^@import[^\n]*\n/, '')
  for (const feature of ['documents', 'jobs']) {
    const styles = await readFile(
      `src/features/${feature}/${feature}.module.css`,
      'utf8',
    )
    await page.setContent('<label class="file">File<input type="file"></label>')
    await page.addStyleTag({ content: `${tokens}\n${global}\n${styles}` })
    for (const density of ['compact', 'standard']) {
      await page.locator('html').evaluate((element, value) => {
        element.setAttribute('data-density', value)
      }, density)
      const input = page.locator('input[type=file]')
      await shot(`${feature}-${density}-file`)
      const dimensions = await input.evaluate((element) => ({
        height: element.getBoundingClientRect().height,
        buttonHeight: parseFloat(
          getComputedStyle(element, '::file-selector-button').height,
        ),
      }))
      expect(dimensions.height, `${feature} ${density}`).toBe(32)
      expect(
        dimensions.buttonHeight,
        `${feature} ${density}`,
      ).toBeLessThanOrEqual(30)
    }
  }
})
