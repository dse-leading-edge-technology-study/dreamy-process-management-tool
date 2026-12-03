import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AppLayout } from '../../app/AppLayout'
import { AppProviders } from '../../app/AppProviders'
import { ApiError, ApiProvider, type WorkspaceApi } from '../../shared/api'
import {
  applyTerminology,
  defaultTerminology,
  i18n,
  registerNamespace,
} from '../../shared/i18n'
import * as messages from './messages'
import { TerminologySettings } from './TerminologySettings'

registerNamespace(messages.namespace, messages)
afterEach(async () => {
  cleanup()
  applyTerminology(defaultTerminology)
  await i18n.changeLanguage('ja')
})

function setup(canEdit: boolean) {
  let current = structuredClone(defaultTerminology)
  const saveTerminology = vi.fn(async (input: typeof current) => {
    if (input.version !== current.version)
      throw new ApiError({
        status: 412,
        code: 'version-conflict',
        title: 'Conflict',
        type: 'conflict',
        correlationId: 'test',
      })
    current = { ...input, version: input.version + 1 }
    return current
  })
  const api = {
    getTerminology: vi.fn(async () => current),
    saveTerminology,
    getPreferences: vi.fn(async () => ({ locale: 'ja', density: 'compact' })),
    getSession: vi.fn(async () => ({
      authenticated: true,
      user: { id: 'u', roles: canEdit ? ['admin'] : [], projectIds: [] },
    })),
  } as unknown as WorkspaceApi
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <AppProviders queryClient={client}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <AppLayout />
          <TerminologySettings canEdit={canEdit} />
        </MemoryRouter>
      </ApiProvider>
    </AppProviders>,
  )
  return {
    api,
    saveTerminology,
    client,
    update: (next: typeof current) => (current = next),
  }
}

describe('company terminology settings', () => {
  it('lets an administrator rename the work unit for every screen', async () => {
    const { saveTerminology } = setup(true)
    expect(
      await screen.findByRole('link', { name: '案件一覧' }),
    ).toBeInTheDocument()
    const japanese = await screen.findByLabelText(/^呼び方（日本語）/)
    expect(japanese).toHaveValue('案件')
    expect(screen.getByText(/入力例：案件・プロジェクト・工事/)).toBeVisible()
    fireEvent.change(japanese, { target: { value: '工事' } })
    fireEvent.change(screen.getByLabelText(/^呼び方（英語・単数）/), {
      target: { value: 'Construction' },
    })
    fireEvent.change(screen.getByLabelText(/^呼び方（英語・複数）/), {
      target: { value: 'Constructions' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(saveTerminology).toHaveBeenCalledWith({
        version: 0,
        ja: { project: '工事' },
        en: { project: 'Construction', projects: 'Constructions' },
      }),
    )
    expect(
      await screen.findByRole('link', { name: '工事一覧' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      '呼び方を保存しました。',
    )
  })
  it('locks the fields while saving so later typing is not discarded', async () => {
    const { saveTerminology } = setup(true)
    let finish!: () => void
    saveTerminology.mockImplementationOnce(
      (input) =>
        new Promise((resolve) => {
          finish = () => resolve({ ...input, version: input.version + 1 })
        }),
    )
    const japanese = await screen.findByLabelText(/^呼び方（日本語）/)
    fireEvent.change(japanese, { target: { value: '工事' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(japanese).toBeDisabled())
    finish()
    await waitFor(() => expect(japanese).toBeEnabled())
    expect(japanese).toHaveValue('工事')
  })
  it('saves a draft against the version it was started from', async () => {
    const { saveTerminology, client, update } = setup(true)
    fireEvent.change(await screen.findByLabelText(/^呼び方（日本語）/), {
      target: { value: '工事' },
    })
    update({
      version: 1,
      ja: { project: '案件' },
      en: { project: 'Job', projects: 'Jobs' },
    })
    await act(() => client.refetchQueries({ queryKey: ['terminology'] }))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(saveTerminology).toHaveBeenCalledWith(
        expect.objectContaining({ version: 0 }),
      ),
    )
  })
  it('keeps the input after a conflict and saves it over the latest term on retry', async () => {
    const { saveTerminology, update } = setup(true)
    fireEvent.change(await screen.findByLabelText(/^呼び方（日本語）/), {
      target: { value: '工事' },
    })
    update({
      version: 1,
      ja: { project: '業務' },
      en: { project: 'Job', projects: 'Jobs' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText(/「業務」/)).toBeTruthy()
    expect(
      (screen.getByLabelText(/^呼び方（日本語）/) as HTMLInputElement).value,
    ).toBe('工事')
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(saveTerminology).toHaveBeenLastCalledWith(
        expect.objectContaining({ version: 1, ja: { project: '工事' } }),
      ),
    )
    expect(await screen.findByText('呼び方を保存しました。')).toBeTruthy()
  })
  it('keeps edits made while the latest term is loaded after a conflict', async () => {
    const { api, update } = setup(true)
    const input = await screen.findByLabelText(/^呼び方（日本語）/)
    fireEvent.change(input, { target: { value: '工事' } })
    const latest = {
      version: 1,
      ja: { project: '業務' },
      en: { project: 'Job', projects: 'Jobs' },
    }
    update(latest)
    let release = () => {}
    vi.mocked(api.getTerminology).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(latest)
        }),
    )
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(api.getTerminology).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(input).toBeEnabled())
    fireEvent.change(input, { target: { value: '工事案件' } })
    release()
    expect(await screen.findByText(/「業務」/)).toBeTruthy()
    expect((input as HTMLInputElement).value).toBe('工事案件')
  })
  it('rejects terms that cannot be inserted into messages', async () => {
    const { saveTerminology } = setup(true)
    fireEvent.change(await screen.findByLabelText(/^呼び方（日本語）/), {
      target: { value: '{{x}}' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(
      await screen.findByText(/波かっこ（\{ \}）を含めずに入力してください/),
    ).toBeVisible()
    expect(saveTerminology).not.toHaveBeenCalled()
  })
  it('shows the term read-only to users who are not administrators', async () => {
    setup(false)
    expect(await screen.findByLabelText(/^呼び方（日本語）/)).toBeDisabled()
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
  })
})
