import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { i18n } from '../../shared/i18n'
import type { ProcessIconCatalog } from '../../shared/api'
import { ProcessIcon } from './ProcessIcon'

afterEach(cleanup)
const catalog: ProcessIconCatalog = {
  settings: {
    version: 1,
    allowOverrides: false,
    colorMode: 'type',
    colors: { wrench: '#aa0022' },
  },
  processTypes: [
    {
      id: 'other',
      icon: 'flag',
      names: { ja: '作業', en: 'Work' },
      color: '#333333',
    },
    {
      id: 'WORK',
      icon: 'circle',
      names: { ja: '作業', en: 'Work' },
      color: '#0066bb',
    },
  ],
}
describe('process icons', () => {
  it('uses the published type code and ignores dormant overrides', async () => {
    await i18n.changeLanguage('ja')
    render(
      <ProcessIcon
        catalog={catalog}
        process={{ typeCode: 'WORK', typeId: 'other', iconOverride: 'wrench' }}
      />,
    )
    const icon = screen.getByRole('img', { name: '作業' })
    expect(icon).toHaveAttribute('title', '作業')
    expect(icon).toHaveStyle({ color: '#0066bb' })
    expect(icon.querySelector('svg')).toHaveClass('lucide-circle')
  })
  it('describes overrides, and supports custom, inherited and gray colors', async () => {
    await i18n.changeLanguage('en')
    const settings = {
      ...catalog.settings,
      allowOverrides: true,
      colorMode: 'icon' as const,
    }
    const process = { typeId: 'WORK', iconOverride: 'wrench' }
    const { rerender } = render(
      <ProcessIcon catalog={{ ...catalog, settings }} process={process} />,
    )
    const icon = screen.getByRole('img', {
      name: 'Work (process override: Assembly)',
    })
    expect(icon).toHaveAttribute('title', 'Work (process override: Assembly)')
    expect(icon).toHaveStyle({ color: '#aa0022' })
    expect(icon.querySelector('svg')).toHaveClass('lucide-wrench')
    rerender(
      <ProcessIcon
        catalog={{ ...catalog, settings: { ...settings, colors: {} } }}
        process={process}
      />,
    )
    expect(icon).toHaveStyle({ color: '#0066bb' })
    rerender(
      <ProcessIcon
        catalog={{ ...catalog, settings: { ...settings, colorMode: 'gray' } }}
        process={process}
      />,
    )
    expect(icon.style.color).toContain('var(--color-text-muted')
  })
})
