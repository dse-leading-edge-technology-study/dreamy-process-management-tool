import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppLayout } from './AppLayout'
import { AppProviders } from './AppProviders'
import { i18n } from '../shared/i18n'
import {
  ListPageHeader,
  PageHeader,
  SelectField,
  tabClassName,
} from '../shared/ui'

const { state, user, projectState, refetch } = vi.hoisted(() => ({
  state: { density: 'compact' as 'compact' | 'standard' },
  projectState: { failed: false, fetching: false },
  refetch: vi.fn(),
  user: {
    name: 'Workspace user',
    initials: 'WU',
    photoUrl: null as string | null,
  },
}))
beforeEach(() => {
  state.density = 'compact'
  document.documentElement.removeAttribute('data-density')
  projectState.failed = false
  projectState.fetching = false
  refetch.mockClear()
  user.name = 'Workspace user'
  user.initials = 'WU'
  user.photoUrl = null
})
vi.mock('../shared/api', () => ({
  useSignOut: () => ({ isPending: false, isError: false }),
  useSession: () => ({
    data: { authenticated: true, user },
  }),
  usePreferences: () => ({
    data: { theme: 'light', locale: 'ja', density: state.density },
  }),
  useEntity: (_resource: string, id: string) => ({
    isError: projectState.failed,
    isFetching: projectState.fetching,
    refetch,
    data: id
      ? {
          id,
          names: {
            ja: id === 'p' ? '東工場' : id === 'r' ? '南工場' : '西工場',
            en: 'Factory',
          },
        }
      : undefined,
  }),
}))
describe('workspace shell', () => {
  it('consolidates project navigation and page actions without repeating the title', () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/projects/p/wbs']}>
          <Routes>
            <Route path="/projects/:id" element={<AppLayout />}>
              <Route
                path="wbs"
                element={
                  <PageHeader
                    title="WBS・簡易計画"
                    subtitle="東工場"
                    actions={<button>追加</button>}
                  />
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    const breadcrumb = screen.getByRole('navigation', { name: 'パンくず' })
    expect(
      within(breadcrumb).getByRole('link', { name: '案件一覧' }),
    ).toHaveAttribute('href', '/projects')
    expect(breadcrumb).not.toHaveTextContent('WBS・簡易計画')
    const projectNavigation = screen.getByRole('navigation', {
      name: '案件ナビゲーション',
    })
    expect(projectNavigation.parentElement).toContainElement(
      screen.getByRole('button', { name: '追加' }),
    )
    expect(screen.getByRole('heading', { name: 'WBS・簡易計画' })).toHaveClass(
      /visuallyHidden/,
    )
    expect(
      screen.queryByText('東工場', { selector: 'div' }),
    ).not.toBeInTheDocument()
  })

  it('shows global list headings in the app header and keeps the primary action in the project bar', () => {
    const { unmount } = render(
      <AppProviders>
        <MemoryRouter initialEntries={['/alerts']}>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route
                path="alerts"
                element={
                  <ListPageHeader
                    title="警告センター"
                    primaryAction={<button>新規</button>}
                  />
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent('警告センター')
    expect(screen.getAllByRole('banner')[0]).toContainElement(heading)
    expect(screen.getByRole('main')).not.toContainElement(heading)
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('button', { name: '新規' }),
    )
    unmount()
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/projects/p/wbs']}>
          <Routes>
            <Route path="/projects/:id" element={<AppLayout />}>
              <Route
                path="wbs"
                element={
                  <ListPageHeader
                    title="WBS・簡易計画"
                    primaryAction={<button>追加</button>}
                    actions={<button>編集</button>}
                  />
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass(
      /visuallyHidden/,
    )
    const projectBar = screen.getByRole('navigation', {
      name: '案件ナビゲーション',
    }).parentElement!
    expect(projectBar).toContainElement(
      screen.getByRole('button', { name: '追加' }),
    )
    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('button', { name: '編集' }),
    )
  })

  it('applies the saved display density to the document root', () => {
    render(
      <AppProviders>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<h1>Projects</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    expect(document.documentElement).toHaveAttribute('data-density', 'compact')
  })

  it('localizes widget accessibility strings and document language together', async () => {
    render(
      <AppProviders>
        <SelectField
          label="Status"
          value="a"
          onChange={() => {}}
          options={[{ value: 'a', label: 'A' }]}
        />
      </AppProviders>,
    )
    expect(document.documentElement.lang).toBe('ja')
    await act(async () => {
      await i18n.changeLanguage('en')
    })
    expect(document.documentElement.lang).toBe('en')
    await userEvent.click(screen.getByRole('button', { name: /Status/ }))
    expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(2)
    await userEvent.keyboard('{Escape}')
    await act(async () => {
      await i18n.changeLanguage('ja')
    })
  })
  it('provides main and project navigation with an account fallback and preserves content on collapse', async () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/projects/p/wbs']}>
          <Routes>
            <Route
              path="/projects/:id"
              element={<AppLayout projectName="Project" />}
            >
              <Route path="wbs" element={<h1>Task structure</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    expect(screen.getByRole('main')).toHaveTextContent('Task structure')
    expect(
      screen.getByRole('link', { name: '工程一覧・ガント' }),
    ).toHaveAttribute('href', '/projects/p/processes')
    expect(screen.getByRole('link', { name: 'WBS・簡易計画' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    for (const link of within(
      screen.getByRole('navigation', { name: '案件ナビゲーション' }),
    ).getAllByRole('link'))
      expect(link).toHaveClass(tabClassName)
    await userEvent.click(screen.getByRole('button', { name: 'メニュー' }))
    expect(screen.getByRole('main')).toHaveTextContent('Task structure')
    expect(screen.getByText('Workspace user')).toBeVisible()
  })
  it('omits project navigation for global routes', () => {
    render(
      <AppProviders>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<h1>Projects</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    expect(
      screen.queryByRole('navigation', { name: '案件ナビゲーション' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '案件一覧' })).toHaveAttribute(
      'href',
      '/projects',
    )
  })
  it('offers only global destinations outside project routes', () => {
    render(
      <AppProviders>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<h1>Projects</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    expect(screen.queryByRole('link', { name: 'WBS' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '概要' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '負荷' })).toHaveAttribute(
      'href',
      '/capacity',
    )
  })
  it('shows the open project name once as text instead of a project switcher', () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/projects/r/wbs']}>
          <Routes>
            <Route path="/projects/:id" element={<AppLayout />}>
              <Route path="wbs" element={<h1>WBS</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    const breadcrumb = screen.getByRole('navigation', { name: 'パンくず' })
    const name = within(breadcrumb).getByText('南工場')
    expect(name.tagName).toBe('STRONG')
    expect(screen.getAllByText('南工場')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /切り替え/ })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
  it('loads project context on direct routes and marks the current tab', async () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/projects/p/gantt']}>
          <Routes>
            <Route path="/projects/:id" element={<AppLayout />}>
              <Route path="gantt" element={<h1>工程一覧・ガント</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    const breadcrumb = screen.getByRole('navigation', { name: 'パンくず' })
    expect(breadcrumb).toHaveTextContent('案件一覧')
    expect(breadcrumb).toHaveTextContent('東工場')
    expect(breadcrumb).not.toHaveTextContent('工程一覧・ガント')
    expect(
      screen.getByRole('link', { name: '工程一覧・ガント' }),
    ).toHaveAttribute('aria-current', 'page')
    expect(
      screen.queryByRole('link', { name: 'ガント' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'WBS・簡易計画' })).toHaveAttribute(
      'href',
      '/projects/p/wbs',
    )
    expect(
      screen.getByRole('heading', { name: '工程一覧・ガント' }),
    ).toBeVisible()
  })
  it.each([
    ['/projects/p/processes/new', '工程の登録'],
    ['/projects/p/processes/process-1', '工程詳細'],
  ])('labels %s in the breadcrumb as %s', (path, label) => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/projects/:id" element={<AppLayout />}>
              <Route path="processes/:processId" element={null} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    const current = within(
      screen.getByRole('navigation', { name: 'パンくず' }),
    ).getByText(label)
    expect(current).toHaveAttribute('aria-current', 'page')
  })
  it('resets project-scoped page state when moving to another project', async () => {
    function ScopedEditor() {
      const [value, setValue] = useState('')
      return (
        <>
          <input
            aria-label="Scoped editor"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Link to="/projects/q/wbs">別の案件</Link>
        </>
      )
    }
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/projects/p/wbs']}>
          <Routes>
            <Route path="/projects/:id" element={<AppLayout />}>
              <Route path="wbs" element={<ScopedEditor />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Scoped editor' }),
      'old task',
    )
    await userEvent.click(screen.getByRole('link', { name: '別の案件' }))
    expect(
      screen.getByRole('navigation', { name: 'パンくず' }),
    ).toHaveTextContent('西工場')
    expect(screen.getByRole('textbox', { name: 'Scoped editor' })).toHaveValue(
      '',
    )
  })
  function projectShell() {
    return (
      <AppProviders>
        <MemoryRouter initialEntries={['/projects/p/wbs']}>
          <Routes>
            <Route path="/projects/:id" element={<AppLayout />}>
              <Route path="wbs" element={<PageHeader title="WBS" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>
    )
  }
  it('hides stale project identity on a failed refresh and exposes retry', async () => {
    const view = render(projectShell())
    expect(document.title).toBe('WBS - 東工場 | Process Workspace')
    projectState.failed = true
    view.rerender(projectShell())
    expect(document.title).toBe('WBS | Process Workspace')
    expect(screen.queryByText('東工場')).not.toBeInTheDocument()
    expect(screen.getAllByText('案件名を取得できませんでした')).toHaveLength(1)
    const retry = screen.getByRole('button', { name: '再試行' })
    expect(retry).toHaveAccessibleDescription('案件名を取得できませんでした')
    await userEvent.click(retry)
    expect(refetch).toHaveBeenCalledTimes(1)
  })
  it.each([false, true])(
    'after retry succeeds, restores the list link unless focus moved (moved=%s)',
    async (moved) => {
      projectState.failed = true
      const view = render(projectShell())
      const breadcrumb = screen.getByRole('navigation', { name: 'パンくず' })
      const list = within(breadcrumb).getByRole('link', { name: '案件一覧' })
      const overview = screen.getByRole('link', { name: '概要' })
      await userEvent.click(screen.getByRole('button', { name: '再試行' }))
      projectState.fetching = true
      projectState.failed = false
      view.rerender(projectShell())
      if (moved) overview.focus()
      projectState.fetching = false
      view.rerender(projectShell())
      expect(breadcrumb).toHaveTextContent('東工場')
      expect(moved ? overview : list).toHaveFocus()
    },
  )
  it('keeps project context on import/export without a project switcher', async () => {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/jobs?projectId=p']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="jobs" element={<h1>取込・出力</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    const breadcrumb = screen.getByRole('navigation', { name: 'パンくず' })
    expect(breadcrumb).toHaveTextContent('東工場')
    expect(
      screen.queryByRole('navigation', { name: '案件ナビゲーション' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /切り替え/ })).toBeNull()
    expect(screen.getByRole('link', { name: '取込・出力' })).toHaveAttribute(
      'href',
      '/jobs?projectId=p',
    )
  })
  it('uses an API photo, recovers from image failure, and provides a person fallback without identity data', () => {
    user.photoUrl = '/profile-photo.png'
    const layout = (
      <AppProviders>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<h1>Projects</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>
    )
    const { rerender } = render(layout)
    const photo = screen.getByAltText('')
    expect(photo).toHaveAttribute('src', '/profile-photo.png')
    fireEvent.error(photo)
    expect(screen.getByText('WU')).toBeVisible()
    user.name = ''
    user.initials = ''
    user.photoUrl = null
    rerender(
      <AppProviders>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<h1>Projects</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    expect(screen.queryByAltText('')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'アカウント' })).toBeVisible()
    expect(screen.queryByText('WU')).not.toBeInTheDocument()
  })
})
describe('tablet overlay menu', () => {
  let tablet = true
  const listeners = new Set<() => void>()
  beforeEach(() => {
    tablet = true
    listeners.clear()
    vi.mocked(window.matchMedia).mockImplementation(
      (query: string) =>
        ({
          get matches() {
            return query === '(max-width: 1279px)' && tablet
          },
          media: query,
          addEventListener: (_: string, listener: () => void) =>
            listeners.add(listener),
          removeEventListener: (_: string, listener: () => void) =>
            listeners.delete(listener),
        }) as unknown as MediaQueryList,
    )
  })
  function renderShell() {
    render(
      <AppProviders>
        <MemoryRouter initialEntries={['/alerts']}>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route
                path="alerts"
                element={
                  <>
                    <a href="#body">本文のリンク</a>
                    <button
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') event.preventDefault()
                      }}
                    >
                      ダイアログ内のボタン
                    </button>
                  </>
                }
              />
              <Route path="jobs" element={<p>取込画面</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AppProviders>,
    )
    const button = screen.getByRole('button', { name: 'メニュー' })
    const shell = button.closest('[data-overlay]') as HTMLElement
    return { button, shell }
  }
  it('links the menu button to the sidebar and closes on outside click and item selection', async () => {
    const { button, shell } = renderShell()
    const sidebar = screen.getByRole('complementary', {
      name: 'メインナビゲーション',
    })
    expect(button).toHaveAttribute('aria-controls', sidebar.id)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(shell).toHaveAttribute('data-overlay', 'true')
    await userEvent.click(
      shell.querySelector('[aria-hidden="true"][class*="backdrop"]')!,
    )
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(button)
    await userEvent.click(
      within(sidebar).getByRole('link', { name: '取込・出力' }),
    )
    expect(screen.getByText('取込画面')).toBeInTheDocument()
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })
  it('closes when focus tabs past the last item and returns focus to the button on Escape', async () => {
    const { button } = renderShell()
    const sidebar = screen.getByRole('complementary', {
      name: 'メインナビゲーション',
    })
    await userEvent.click(button)
    const links = within(sidebar).getAllByRole('link')
    links[links.length - 1].focus()
    await userEvent.tab()
    expect(sidebar).not.toContainElement(document.activeElement as HTMLElement)
    expect(button).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(button)
    links[2].focus()
    await userEvent.keyboard('{Escape}')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveFocus()
  })
  it('closes the overlay when tabbing backwards from the menu button', async () => {
    const { button } = renderShell()
    await userEvent.click(button)
    await userEvent.tab({ shift: true })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).not.toHaveFocus()
  })
  it('ignores Escape handled elsewhere and resets when the width changes', async () => {
    const { button } = renderShell()
    await userEvent.click(button)
    screen.getByRole('button', { name: 'ダイアログ内のボタン' }).focus()
    await userEvent.keyboard('{Escape}')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(button)
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    act(() => {
      tablet = false
      listeners.forEach((listener) => listener())
    })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    act(() => {
      tablet = true
      listeners.forEach((listener) => listener())
    })
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })
})
