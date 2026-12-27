import { act, renderHook } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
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

it('restores a search if Back returns to the last rendered entry before the next render', () => {
  const apply = vi.fn()
  const cancel = vi.fn()
  const { result } = renderHook(
    () => {
      useKeywordHistorySync(cancel, apply)
      return useNavigate()
    },
    { wrapper: MemoryRouter },
  )
  act(() => {
    void result.current('/alerts?q=bbb')
  })
  expect(apply).not.toHaveBeenCalled()

  const previous = { url: window.location.href, state: window.history.state }
  try {
    // The browser pushed ?q=ccc, then went back before React had a chance
    // to render it. From the router's perspective the key never changed.
    window.history.replaceState(null, '', '/alerts?q=bbb')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(cancel).toHaveBeenCalledOnce()
    expect(apply).toHaveBeenCalledExactlyOnceWith('bbb')
    window.history.replaceState(null, '', '/jobs?q=another')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(apply).toHaveBeenCalledOnce()
  } finally {
    window.history.replaceState(previous.state, '', previous.url)
  }
})
