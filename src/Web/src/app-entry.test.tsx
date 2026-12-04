// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import App from './App'
import { AppProviders } from './app/AppProviders'
import { router } from './app/router'
import { getConfiguredApi } from './shared/api/factory'
import { applyTerminology, defaultTerminology } from './shared/i18n'

interface DocumentProps {
  projectId: string
  processId?: string
  readOnly?: boolean
  onBack?: () => void
}

const documentRender = vi.hoisted(() => vi.fn<(props: DocumentProps) => void>())

vi.mock('./features/documents/DocumentsPanel', () => {
  function DocumentsPanel(props: DocumentProps) {
    documentRender(props)
    return <p>Connected process documents</p>
  }
  return { DocumentsPanel, default: DocumentsPanel }
})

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
  expect(await screen.findByRole('heading', { name: '案件一覧' })).toBeTruthy()
  expect(screen.getByRole('main')).toBeTruthy()
  expect(screen.queryByText('Vite + React')).toBeNull()
})

test('the process route connects the shared documents panel with its scope and permissions', async () => {
  render(
    <AppProviders>
      <App />
    </AppProviders>,
  )
  await act(() => router.navigate('/projects/project-1/processes/process-1-5'))
  expect(await screen.findByRole('heading', { name: '工程詳細' })).toBeTruthy()
  expect(await screen.findByText('PJ-2026-001-5 引渡し')).toBeTruthy()
  expect(await screen.findByText('Connected process documents')).toBeTruthy()
  expect(documentRender).toHaveBeenCalledWith({
    projectId: 'project-1',
    processId: 'process-1-5',
    readOnly: false,
    onBack: expect.any(Function),
  })
}, 15000)

test.each([
  '/cross-projects/gantt',
  '/cross-projects/gantt?projects=project-1',
  '/cross-projects/gantt?projects=project-1,project-1',
])(
  'cross-project selection returns to projects for %s',
  async (target) => {
    render(
      <AppProviders>
        <App />
      </AppProviders>,
    )
    await act(() => router.navigate(target))
    expect(
      await screen.findByRole(
        'heading',
        { name: '案件一覧' },
        { timeout: 5000 },
      ),
    ).toBeTruthy()
    expect(router.state.location.pathname).toBe('/projects')
  },
  15000,
)

test('two distinct project selections open the cross-project workspace', async () => {
  render(
    <AppProviders>
      <App />
    </AppProviders>,
  )
  await act(() =>
    router.navigate('/cross-projects/gantt?projects=project-1,project-2'),
  )
  expect(
    await screen.findByRole('heading', { name: '工程一覧・ガント' }),
  ).toBeTruthy()
  expect(router.state.location.pathname).toBe('/cross-projects/gantt')
})

test('the root error page uses the saved company term', async () => {
  const terminology = vi
    .spyOn(getConfiguredApi(), 'getTerminology')
    .mockResolvedValue({
      version: 2,
      ja: { project: '工事' },
      en: { project: 'Construction', projects: 'Constructions' },
    })
  window.history.replaceState(null, '', '/no-such-page')
  try {
    render(
      <AppProviders>
        <App />
      </AppProviders>,
    )
    await act(() => router.navigate('/no-such-page'))
    expect(await screen.findByRole('link', { name: '工事一覧へ' })).toBeTruthy()
  } finally {
    terminology.mockRestore()
    applyTerminology(defaultTerminology)
  }
})
