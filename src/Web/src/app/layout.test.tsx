import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppLayout } from './AppLayout'
import { AppProviders } from './AppProviders'
import { i18n } from '../shared/i18n'
import { SelectField } from '../shared/ui'

const { user } = vi.hoisted(() => ({
  user: {
    name: 'Workspace user',
    initials: 'WU',
    photoUrl: null as string | null,
  },
}))
beforeEach(() => {
  user.name = 'Workspace user'
  user.initials = 'WU'
  user.photoUrl = null
})
vi.mock('../shared/api', () => ({
  useSession: () => ({
    data: { authenticated: true, user },
  }),
  usePreferences: () => ({ data: { theme: 'light', locale: 'ja' } }),
}))
describe('workspace shell', () => {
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
    expect(screen.getByRole('link', { name: '工程一覧' })).toHaveAttribute(
      'href',
      '/projects/p/processes',
    )
    expect(screen.getByRole('link', { name: 'WBS' })).toHaveAttribute(
      'aria-current',
      'page',
    )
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
  it('keeps safe project-selection destinations available outside project routes', () => {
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
    expect(screen.getByRole('link', { name: 'サマリー' })).toHaveAttribute(
      'href',
      '/projects?target=overview',
    )
    expect(screen.getByRole('link', { name: 'WBS' })).toHaveAttribute(
      'href',
      '/projects?target=wbs',
    )
    expect(screen.getByRole('link', { name: '工程一覧' })).toHaveAttribute(
      'href',
      '/projects?target=processes',
    )
    expect(screen.getByRole('link', { name: '負荷・能力' })).toHaveAttribute(
      'href',
      '/projects?target=capacity',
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
