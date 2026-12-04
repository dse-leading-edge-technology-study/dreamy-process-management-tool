import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TruncatedText } from './TruncatedText'

function mockWidths(scrollWidth: number, clientWidth: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(
    scrollWidth,
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(
    clientWidth,
  )
}
afterEach(() => vi.restoreAllMocks())

describe('TruncatedText', () => {
  const text = '東工場 生産ライン更新 第二期 搬送設備と検査工程の全面刷新'
  it('stays out of the tab order and shows no tooltip when the text fits', () => {
    mockWidths(100, 100)
    render(<TruncatedText text={text} />)
    const element = screen.getByText(text)
    expect(element).not.toHaveAttribute('tabindex')
    fireEvent.focus(element)
    expect(document.querySelectorAll(`[class*="textTooltip"]`)).toHaveLength(0)
  })
  it('reveals the full text on keyboard focus and tap when clipped', () => {
    mockWidths(400, 120)
    render(<TruncatedText text={text} />)
    const element = screen.getByText(text, { selector: 'strong' })
    expect(element).toHaveAttribute('tabindex', '0')
    fireEvent.focus(element)
    const tooltip = () => document.querySelector('[class*="textTooltip"]')
    expect(tooltip()).toHaveTextContent(text)
    fireEvent.keyDown(element, { key: 'Escape' })
    expect(tooltip()).toBeNull()
    fireEvent.click(element)
    expect(tooltip()).toHaveTextContent(text)
    fireEvent.blur(element)
    expect(tooltip()).toBeNull()
  })
})
