// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import App from './App'

beforeEach(() => {
  window.history.replaceState(null, '', '/projects')
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  )
})

test('the app entry opens the project workspace instead of the scaffold screen', async () => {
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'プロジェクト', exact: true })).toBeTruthy()
  expect(screen.getByRole('main')).toBeTruthy()
  expect(screen.queryByText('Vite + React')).toBeNull()
})
