// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import App from './App'
import { AppProviders } from './app/AppProviders'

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
  render(
    <AppProviders>
      <App />
    </AppProviders>,
  )
  expect(screen.getByRole('status').textContent).toBe('読み込み中')
  expect(
    await screen.findByRole('heading', { name: 'プロジェクト' }),
  ).toBeTruthy()
  expect(screen.getByRole('main')).toBeTruthy()
  expect(screen.queryByText('Vite + React')).toBeNull()
})
