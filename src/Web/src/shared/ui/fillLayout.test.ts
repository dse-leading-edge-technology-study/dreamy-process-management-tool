import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('fill-height table layout', () => {
  const rule = (css: string, selector: string) =>
    new RegExp(`${selector}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ''
  const ui = readFileSync(resolve('src/shared/ui/ui.module.css'), 'utf8')
  const layout = readFileSync(resolve('src/app/layout.module.css'), 'utf8')

  it('lets the main column scroll instead of shrinking the table', () => {
    const main = rule(layout, '\\.main')
    expect(main).toMatch(/flex-direction:\s*column/)
    expect(main).toMatch(/overflow:\s*auto/)
    const fill = rule(ui, '\\.tableFill')
    expect(fill).toMatch(/max-height:\s*none/)
    expect(fill).toMatch(/flex-shrink:\s*0/)
  })
})
