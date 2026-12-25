import { describe, expect, it } from 'vitest'
import { revealInline } from './revealInline'

describe('bringing controls into view between sticky columns', () => {
  // A one-pixel border, 48px selection and 72px action columns leave
  // the interval [169, 409] of the viewport available for scrolling.
  it.each([
    ['already visible', 169, 240, 200],
    ['partly behind selection', 158.4, 40, 189],
    ['partly behind actions', 387.5, 40, 219],
    ['oversized on the left', 100, 260, 131],
    ['oversized on the right', 200, 260, 231],
    ['oversized and already spanning the pane', 120, 310, 200],
  ] as const)('%s', (_, left, width, expected) => {
    const pane = document.createElement('div')
    const button = document.createElement('button')
    pane.append(button)
    Object.defineProperties(pane, {
      clientLeft: { value: 1 },
      clientWidth: { value: 360 },
      scrollWidth: { value: 800 },
    })
    pane.getBoundingClientRect = () => new DOMRect(120, 80, 362, 220)
    button.getBoundingClientRect = () => new DOMRect(left, 100, width, 24)
    pane.scrollLeft = 200
    pane.scrollTop = 50
    revealInline(pane, button, 48, 72)
    expect(pane.scrollLeft).toBe(expected)
    expect(pane.scrollTop).toBe(50)
  })
})
