import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider } from '../../shared/api'
import { problem } from '../../shared/api/errors'
import { createStubApi } from '../../shared/api/stub'
import SignInPage from './SignInPage'
import { i18n, registerNamespace } from '../../shared/i18n'
import { namespace, ja, en } from './messages'

const clients: ReturnType<typeof createStubApi>[] = []
beforeEach(async () => {
  registerNamespace(namespace, { ja, en })
  await i18n.changeLanguage('ja')
})
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
function setup() {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/sign-in']}>
          <Routes>
            <Route path="/sign-in" element={<SignInPage />} />
            <Route path="/projects" element={<h1>Projects destination</h1>} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return api
}
describe('sign in states', () => {
  it('provides one main landmark containing the isolated authentication UI', () => {
    setup()
    const main = screen.getByRole('main')
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(
      within(main).getByRole('heading', { level: 1, name: ja.title }),
    ).toBeVisible()
    expect(
      within(main).getByRole('button', { name: '組織アカウントでサインイン' }),
    ).toBeVisible()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
  it('creates a session through the API and navigates to projects', async () => {
    const api = setup()
    const signIn = vi.spyOn(api, 'signIn')
    await userEvent.click(
      screen.getByRole('button', { name: '組織アカウントでサインイン' }),
    )
    expect(
      await screen.findByRole('heading', { name: 'Projects destination' }),
    ).toBeVisible()
    expect(signIn).toHaveBeenCalledOnce()
  })
  it('keeps failed authentication distinct from an expired session and allows retry', async () => {
    const api = setup()
    vi.spyOn(api, 'signIn').mockRejectedValueOnce(
      problem(401, 'authentication-failed'),
    )
    await userEvent.click(
      screen.getByRole('button', { name: '組織アカウントでサインイン' }),
    )
    expect(
      await screen.findByRole('heading', {
        name: 'サインインできませんでした',
      }),
    ).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: '組織アカウントでサインイン' }),
    )
    expect(
      await screen.findByRole('heading', { name: 'Projects destination' }),
    ).toBeVisible()
  })
  it('does not display projects for a denied account', async () => {
    const api = setup()
    vi.spyOn(api, 'signIn').mockRejectedValueOnce(problem(403, 'access-denied'))
    await userEvent.click(
      screen.getByRole('button', { name: '組織アカウントでサインイン' }),
    )
    expect(
      await screen.findByRole('heading', {
        name: 'アクセスが許可されていません',
      }),
    ).toBeVisible()
    expect(
      screen.queryByRole('heading', { name: 'Projects destination' }),
    ).not.toBeInTheDocument()
  })
})
