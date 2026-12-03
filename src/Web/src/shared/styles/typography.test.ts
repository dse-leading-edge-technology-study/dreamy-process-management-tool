import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const src = resolve(process.cwd(), 'src')
const readCss = (path: string) => readFileSync(resolve(src, path), 'utf8')
const tokens = readCss('shared/styles/tokens.css')
const controls = readCss('shared/ui/ui.module.css')
const processes = readCss('features/processes/processes.module.css')

describe('typography and control sizing', () => {
  it('uses the five font size tokens in every CSS font-size declaration', () => {
    for (const [name, size] of Object.entries({
      xs: 11,
      sm: 12,
      md: 14,
      lg: 16,
      xl: 20,
    })) {
      expect(tokens).toContain(`--font-${name}: ${size}px`)
    }
    const files = readdirSync(src, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
      .map((entry) => resolve(entry.parentPath, entry.name))
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const css = readFileSync(file, 'utf8')
      for (const declaration of css.matchAll(/font-size:\s*([^;]+);/g)) {
        expect(declaration[1], file).toMatch(/^var\(--font-(xs|sm|md|lg|xl)\)$/)
      }
    }
  })

  it('uses standard and compact heights for controls in both densities', () => {
    expect(tokens).toContain('--control-standard: 32px')
    expect(tokens).toContain('--control-compact: 24px')
    expect(controls).toMatch(
      /\.button\s*\{[^}]*min-height:\s*var\(--control-standard\)/s,
    )
    expect(controls).toMatch(
      /\.button\[data-size='sm'\]\s*\{[^}]*min-height:\s*var\(--control-compact\)/s,
    )
    expect(controls).toMatch(
      /\.input,\s*\.selectButton\s*\{[^}]*min-height:\s*var\(--control-standard\)/s,
    )
    expect(processes).toMatch(
      /\.pane table td button\s*\{[^}]*height:\s*var\(--control-compact\)/s,
    )
  })
})
