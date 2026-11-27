import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ThemeProvider, useTheme } from './useTheme'
import { resolveTheme, readTheme, themeStorageKey } from '../lib/theme'

describe('theme preferences', () => {
  it('persists an explicit preference and follows system changes only in system mode', async () => {
    const listeners = new Set<() => void>()
    const media = {
      matches: false,
      addEventListener: vi.fn((_name, fn) => {
        listeners.add(fn)
      }),
      removeEventListener: vi.fn((_name, fn) => {
        listeners.delete(fn)
      }),
    }
    vi.spyOn(window, 'matchMedia').mockReturnValue(
      media as unknown as MediaQueryList,
    )
    function Controls() {
      const { theme, setTheme } = useTheme()
      return (
        <button
          onClick={() => setTheme(theme === 'system' ? 'dark' : 'system')}
        >
          {theme}
        </button>
      )
    }
    render(
      <ThemeProvider>
        <Controls />
      </ThemeProvider>,
    )
    expect(document.documentElement.dataset.theme).toBe('light')
    act(() => {
      media.matches = true
      listeners.forEach((fn) => fn())
    })
    expect(document.documentElement.dataset.theme).toBe('dark')
    await userEvent.click(screen.getByRole('button'))
    expect(localStorage.getItem(themeStorageKey)).toBe('dark')
    act(() => {
      media.matches = false
      listeners.forEach((fn) => fn())
    })
    expect(document.documentElement.dataset.theme).toBe('dark')
    await userEvent.click(screen.getByRole('button'))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(media.removeEventListener).toHaveBeenCalled()
  })
  it('ignores invalid stored preferences and resolves explicit choices', () => {
    localStorage.setItem(themeStorageKey, 'invalid')
    expect(readTheme()).toBe('system')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    localStorage.setItem(themeStorageKey, 'light')
    expect(readTheme()).toBe('light')
  })
  it('falls back when storage cannot be read and rejects missing provider usage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Unavailable')
    })
    expect(readTheme()).toBe('system')
    function Missing() {
      useTheme()
      return null
    }
    expect(() => render(<Missing />)).toThrow('useTheme requires ThemeProvider')
  })
})
