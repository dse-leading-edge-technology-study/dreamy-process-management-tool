import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { InlineProcessEdit } from './InlineProcessEdit'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await api.dispose()
})
async function setup(field = 'name') {
  const process = await api.get('processes', 'process-1-3')
  const metadata = await api.getProcessMetadata(process.projectId)
  const close = vi.fn(),
    dirty = vi.fn()
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <InlineProcessEdit
          process={process}
          metadata={metadata}
          initialField={field}
          onClose={close}
          onDirtyChange={dirty}
        />
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { process, metadata, close, dirty }
}
describe('authorized inline editing', () => {
  it('validates a required name, saves the trimmed edit and reports dirty state', async () => {
    const { process, close, dirty } = await setup()
    expect(
      screen
        .getByRole('button', { name: 'Cancel' })
        .compareDocumentPosition(screen.getByRole('button', { name: 'Save' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    fireEvent.change(
      screen.getByLabelText('Process name', { selector: 'input' }),
      { target: { value: '  ' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter a value')).toBeVisible()
    expect(close).not.toHaveBeenCalled()
    fireEvent.change(
      screen.getByLabelText('Process name', { selector: 'input' }),
      { target: { value: '  Revised work  ' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(close).toHaveBeenCalledOnce())
    expect((await api.get('processes', process.id)).name).toBe('Revised work')
    expect(dirty).toHaveBeenCalledWith(true)
  })
  it.each(['progress', 'effort'] as const)(
    'persists numeric %s while leaving canonical schedule unchanged',
    async (field) => {
      const { process, close } = await setup(field)
      fireEvent.change(
        screen.getByLabelText(i18n.t(`processes:${field}`), {
          selector: 'input',
        }),
        { target: { value: '12' } },
      )
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(close).toHaveBeenCalledOnce())
      const saved = await api.get('processes', process.id)
      expect(saved[field]).toBe(12)
      expect(saved.startDate).toBe(process.startDate)
    },
  )
  it('clears optional effort instead of converting missing input to zero', async () => {
    const { process, close } = await setup('effort')
    fireEvent.change(
      screen.getByLabelText('Planned effort', { selector: 'input' }),
      { target: { value: '' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(close).toHaveBeenCalled())
    expect((await api.get('processes', process.id)).effort).toBeNull()
  })
  it('saves a row color and can restore the default without changing type color', async () => {
    const { process, close } = await setup('barColor')
    const actions = screen
      .getAllByRole('button')
      .map((button) => button.textContent)
      .filter((name) =>
        ['Cancel', i18n.t('processes:defaultColor'), 'Save'].includes(
          name ?? '',
        ),
      )
    expect(actions).toEqual([
      'Cancel',
      i18n.t('processes:defaultColor'),
      'Save',
    ])
    fireEvent.change(
      screen.getByLabelText(i18n.t('processes:barColor'), {
        selector: 'input',
      }),
      { target: { value: '#ff0000' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(close).toHaveBeenCalled())
    expect((await api.get('processes', process.id)).barColor).toBe('#ff0000')
    cleanup()
    const restored = await setup('barColor')
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:defaultColor') }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(restored.close).toHaveBeenCalled())
    expect((await api.get('processes', process.id)).barColor).toBeNull()
  })
  it('selects attributes using the active language and persists their typed numeric value', async () => {
    const { process, close } = await setup()
    await userEvent.click(
      screen.getByLabelText(i18n.t('processes:inline'), { selector: 'button' }),
    )
    await userEvent.click(screen.getByRole('option', { name: 'Quantity' }))
    fireEvent.change(screen.getByLabelText('Quantity', { selector: 'input' }), {
      target: { value: '3' },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(close).toHaveBeenCalled())
    expect((await api.get('processes', process.id)).attributes.quantity).toBe(3)
  })
  it('retains stale input when reload fails, reloads the version and explicitly retries', async () => {
    const { process, close } = await setup()
    await api.update('processes', process.id, {
      version: process.version,
      description: 'Concurrent revision',
    })
    fireEvent.change(
      screen.getByLabelText('Process name', { selector: 'input' }),
      { target: { value: 'Local revision' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
    api.setScenario({ failure: 'network' })
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:reload') }),
    )
    await screen.findByRole('alert')
    expect(
      screen.getByLabelText('Process name', { selector: 'input' }),
    ).toHaveValue('Local revision')
    api.setScenario({})
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:reload') }),
    )
    await screen.findByText(new RegExp(i18n.t('processDetail:current')))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(close).toHaveBeenCalled())
    expect((await api.get('processes', process.id)).name).toBe('Local revision')
  })
  it('requires confirmation to discard dirty input and supports staying in the editor', async () => {
    const { close } = await setup()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(close).toHaveBeenCalledOnce()
    close.mockClear()
    fireEvent.change(
      screen.getByLabelText('Process name', { selector: 'input' }),
      { target: { value: 'Unsubmitted' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    const confirm = screen.getByRole('dialog', {
      name: i18n.t('common:discardTitle'),
    })
    await userEvent.click(
      within(confirm).getByRole('button', {
        name: i18n.t('common:keepEditing'),
      }),
    )
    expect(close).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('common:discard') }),
    )
    expect(close).toHaveBeenCalledOnce()
  })
})
