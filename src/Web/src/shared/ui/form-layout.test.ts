import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('form layout', () => {
  it('keeps section headings separated from their first input row', () => {
    const style = document.createElement('style')
    style.textContent = readFileSync(
      join(
        process.cwd(),
        'src',
        'shared',
        'ui',
        'form-layout.module.css',
      ),
      'utf8',
    )
    document.head.append(style)

    const section = document.createElement('fieldset')
    section.className = 'section'
    const legend = document.createElement('legend')
    section.append(legend)
    document.body.append(section)

    try {
      expect(
        Number.parseFloat(window.getComputedStyle(legend).marginBottom),
      ).toBeGreaterThan(0)
    } finally {
      style.remove()
      section.remove()
    }
  })
})
