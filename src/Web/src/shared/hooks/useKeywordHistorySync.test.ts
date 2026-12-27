import { renderHook } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { useDebouncedCallback } from './useDebouncedCallback'
import { useKeywordHistorySync } from './useKeywordHistorySync'

afterEach(() => {
  vi.useRealTimers()
})

it('cancels the keyword timer on popstate before the router finishes rendering', () => {
  vi.useFakeTimers()
  const push = vi.fn()
  const { result } = renderHook(
    () => {
      const [schedule, cancel] = useDebouncedCallback(push, 300)
      useKeywordHistorySync(cancel, vi.fn())
      return schedule
    },
    { wrapper: MemoryRouter },
  )
  result.current('first')
  vi.advanceTimersByTime(300)
  expect(push).toHaveBeenCalledWith('first')
  push.mockClear()

  result.current('pending')
  // Keep the router on the previous location to simulate a slow transition.
  window.dispatchEvent(new PopStateEvent('popstate'))
  vi.advanceTimersByTime(300)
  expect(push).not.toHaveBeenCalled()

  result.current('new search')
  vi.advanceTimersByTime(300)
  expect(push).toHaveBeenCalledWith('new search')
})
