import 'fake-indexeddb/auto'
import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiProvider } from '../shared/api'
import { createStubApi } from '../shared/api/stub'
import { defaultPreferences, syntheticUser } from '../shared/api/seed'
import { i18n } from '../shared/i18n'
import { themeStorageKey } from '../shared/lib/theme'
import SignInPage from '../pages/sign-in/SignInPage'
import SettingsPage from '../pages/settings/SettingsPage'
import { SessionBoundary } from './SessionBoundary'
import { UnsavedChangesProvider } from './UnsavedChangesProvider'
import { AppProviders } from './AppProviders'
import { AppLayout } from './AppLayout'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  await i18n.changeLanguage('ja')
  for (const api of clients.splice(0)) await api.dispose()
})
function setup(route = '/settings?previous=private') {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30000 } },
  })
  const router = createMemoryRouter(
    [
      { path: '/sign-in', element: <SignInPage /> },
      {
        path: '/',
        element: (
          <SessionBoundary>
            <UnsavedChangesProvider>
              <AppLayout />
            </UnsavedChangesProvider>
          </SessionBoundary>
        ),
        children: [
          { path: 'settings', element: <SettingsPage /> },
          { path: 'projects', element: <h1>Project destination</h1> },
        ],
      },
    ],
    { initialEntries: [route] },
  )
  const mount = () =>
    render(
      <AppProviders queryClient={client}>
        <ApiProvider api={api}>
          <RouterProvider router={router} />
        </ApiProvider>
      </AppProviders>,
    )
  return { api, client, router, mount }
}

it('keeps the draft and session after a failed sign-out, and opens a clean workspace for a new account', async () => {
  const { api, client, router, mount } = setup()
  const user = userEvent.setup()
  await api.savePreferences({
    ...(await api.getPreferences()),
    locale: 'en',
    theme: 'dark',
    density: 'standard',
  })
  const signOut = vi
    .spyOn(api, 'signOut')
    .mockRejectedValueOnce(new Error('offline'))
  client.setQueryData(['workspace', 'private'], { draft: true })
  mount()
  const week = await screen.findByLabelText('Week starts on')
  await user.selectOptions(week, '0')
  await user.click(screen.getByRole('button', { name: 'Workspace User' }))
  expect(await screen.findByText(/System administrator/)).toBeVisible()
  await user.tab()
  expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(signOut).not.toHaveBeenCalled()
  await user.click(await screen.findByRole('button', { name: 'Discard' }))
  expect(await screen.findByText(/Unable to sign out/)).toBeVisible()
  await user.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!)
  expect(router.state.location.pathname).toBe('/settings')
  expect(week).toHaveValue('0')
  expect(client.getQueryData(['workspace', 'private'])).toEqual({ draft: true })
  await user.click(screen.getByRole('button', { name: 'Workspace User' }))
  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  await user.click(screen.getByRole('button', { name: 'Discard' }))
  const login = await screen.findByRole('button', {
    name: '組織アカウントでサインイン',
  })
  expect(client.getQueryData(['workspace', 'private'])).toBeUndefined()
  expect(client.getQueryData(['preferences'])).toBeUndefined()
  expect(localStorage.getItem(themeStorageKey)).toBe('system')
  expect(document.documentElement.dataset.density).toBeUndefined()
  const signIn = api.signIn.bind(api)
  vi.spyOn(api, 'signIn').mockImplementation(async () => {
    await signIn()
    return {
      authenticated: true,
      user: {
        ...syntheticUser,
        id: 'next',
        name: 'New user',
        roles: ['guest'],
      },
    }
  })
  vi.spyOn(api, 'getPreferences').mockResolvedValue({
    ...defaultPreferences,
    theme: 'light',
  })
  await user.click(login)
  await screen.findByRole('heading', { name: 'Project destination' })
  await screen.findByRole('button', { name: 'New user' })
  expect(router.state.location.search).toBe('')
  expect(screen.queryByText('Workspace User')).toBeNull()
  await user.click(screen.getByRole('link', { name: '個人設定' }))
  expect(await screen.findByLabelText('週開始')).toHaveValue('1')
  expect(await screen.findByLabelText('テーマ')).toHaveValue('light')
  await waitFor(() =>
    expect(document.documentElement.dataset.density).toBe('compact'),
  )
}, 20000)

it('guards direct and history access when signed out without fetching private preferences', async () => {
  const { api, client, router, mount } = setup('/projects')
  await api.signOut()
  const prefs = vi.spyOn(api, 'getPreferences')
  mount()
  await screen.findByRole('heading', { name: 'サインイン' })
  expect(prefs).not.toHaveBeenCalled()
  expect(client.getQueryData(['preferences'])).toBeUndefined()
  await act(async () => {
    await router.navigate('/settings')
  })
  await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
  expect(prefs).not.toHaveBeenCalled()
  expect(screen.queryByLabelText('週開始')).toBeNull()
})
