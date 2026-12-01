import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiProvider } from '../../shared/api'
import type { Process } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import { processDetail } from '../../pages/process-detail/messages'
import { ChangeDialog } from './ChangeDialog'
import { addDays } from '../../shared/lib/dateOnly'

let api: ReturnType<typeof createStubApi>, process: Process
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  process = await api.get('processes', 'process-1-3')
  registerNamespace('processDetail', processDetail)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
function setup() {
  const accepted = vi.fn(),
    closed = vi.fn()
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <ChangeDialog
          projectId={process.projectId}
          processes={[process]}
          onClose={closed}
          onAccepted={accepted}
        />
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { accepted, closed }
}
async function preview() {
  await userEvent.type(screen.getByLabelText(/Days to move/), '5')
  await userEvent.type(
    screen.getByLabelText(/Reason for change/),
    'Move schedule',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Refresh preview' }))
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Submit for approval' }),
    ).toBeEnabled(),
  )
}
describe('schedule change approval dialog', () => {
  it('names dependent processes outside the selection and shows empty exclusions', async () => {
    setup()
    await preview()
    expect(screen.getAllByRole('cell', { name: 'Testing' })).not.toHaveLength(0)
    expect(
      screen.queryByRole('cell', { name: 'process-1-4' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Excluded processes & stop reasons' })
        .nextElementSibling,
    ).toHaveTextContent('None')
  })
  it('previews and submits due-date bulk changes without directly changing canonical dates', async () => {
    const { accepted } = setup()
    await userEvent.click(screen.getByLabelText('Change method'))
    await userEvent.click(
      screen.getByRole('option', { name: 'Attribute change' }),
    )
    await userEvent.click(screen.getByLabelText('Change field'))
    await userEvent.click(
      await screen.findByRole('option', { name: 'Due date' }),
    )
    await userEvent.type(
      screen.getByLabelText('Due date', { selector: 'input' }),
      '2026-11-27',
    )
    await userEvent.type(
      screen.getByLabelText(/Reason for change/),
      'Delivery adjustment',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh preview' }),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Submit for approval' }),
      ).toBeEnabled(),
    )
    expect((await api.get('processes', process.id)).dueDate).toBe(
      process.dueDate,
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Submit for approval' }),
    )
    await waitFor(() =>
      expect(accepted).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'pending' }),
      ),
    )
    expect((await api.get('processes', process.id)).dueDate).toBe(
      process.dueDate,
    )
  })
  it.each([
    {
      language: 'ja',
      dateFormat: 'dd/MM/yyyy',
      timeZone: 'Pacific/Honolulu',
      startLabel: '予定開始日',
      endLabel: '予定完了日',
    },
    {
      language: 'en',
      dateFormat: 'MM/dd/yyyy',
      timeZone: 'Asia/Tokyo',
      startLabel: 'Planned start',
      endLabel: 'Planned end',
    },
    {
      language: 'en',
      dateFormat: 'yyyy-MM-dd',
      timeZone: 'Pacific/Honolulu',
      startLabel: 'Planned start',
      endLabel: 'Planned end',
    },
  ] as const)(
    'localizes preview dates with $language/$dateFormat independent of timezone',
    async ({ language, dateFormat, timeZone, startLabel, endLabel }) => {
      const preferences = await api.getPreferences()
      await api.savePreferences({ ...preferences, dateFormat, timeZone })
      await i18n.changeLanguage(language)
      setup()
      await userEvent.type(
        screen.getByLabelText(new RegExp(i18n.t('processDetail:days'))),
        '5',
      )
      await userEvent.type(
        screen.getByLabelText(new RegExp(i18n.t('processDetail:reason'))),
        '納入日程の調整',
      )
      await userEvent.click(
        screen.getByRole('button', { name: i18n.t('processDetail:preview') }),
      )
      if (!process.startDate || !process.endDate)
        throw new Error('Scheduled process required')
      const display = (date: string) => {
        const [year, month, day] = date.split('-')
        return dateFormat === 'dd/MM/yyyy'
          ? `${day}/${month}/${year}`
          : dateFormat === 'MM/dd/yyyy'
            ? `${month}/${day}/${year}`
            : date
      }
      expect(
        await screen.findByRole('cell', {
          name: `${startLabel}: ${display(process.startDate)} · ${endLabel}: ${display(process.endDate)}`,
        }),
      ).toBeVisible()
      expect(
        screen.getByRole('cell', {
          name: `${startLabel}: ${display(addDays(process.startDate, 5))} · ${endLabel}: ${display(addDays(process.endDate, 5))}`,
        }),
      ).toBeVisible()
      expect(screen.queryByText(/startDate:|endDate:/)).not.toBeInTheDocument()
      expect((await api.get('processes', process.id)).startDate).toBe(
        process.startDate,
      )
    },
  )
  it('submits only a preview, closes on accepted and preserves canonical dates', async () => {
    const { accepted } = setup()
    await preview()
    await userEvent.click(
      screen.getByRole('button', { name: 'Submit for approval' }),
    )
    await waitFor(() =>
      expect(accepted).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'pending' }),
      ),
    )
    expect((await api.get('processes', process.id)).startDate).toBe(
      process.startDate,
    )
  })
  it('invalidates the preview when inputs change and never submits stale input', async () => {
    const { accepted } = setup()
    await preview()
    await userEvent.type(screen.getByLabelText(/Reason for change/), ' revised')
    expect(
      screen.getByRole('button', { name: 'Submit for approval' }),
    ).toBeDisabled()
    expect(
      screen.getByText('The preview is stale. Refresh the preview.'),
    ).toBeVisible()
    expect(accepted).not.toHaveBeenCalled()
  })
  it('retains the dialog and local values after a stale server version', async () => {
    const { accepted } = setup()
    await preview()
    await api.update('processes', process.id, {
      version: process.version,
      name: 'Concurrent change',
    })
    await userEvent.click(
      screen.getByRole('button', { name: 'Submit for approval' }),
    )
    expect(
      await screen.findByText(
        'This record has changed. Check your inputs and reload.',
      ),
    ).toBeVisible()
    expect(screen.getByLabelText(/Reason for change/)).toHaveValue(
      'Move schedule',
    )
    expect(accepted).not.toHaveBeenCalled()
  })
  it('checks an unknown submission receipt without silently resending', async () => {
    const { accepted } = setup()
    await preview()
    api.setScenario({ failure: 'unknown' })
    await userEvent.click(
      screen.getByRole('button', { name: 'Submit for approval' }),
    )
    const checkReceipt = await screen.findByRole('button', {
      name: 'Check receipt',
    })
    expect(
      screen.getByRole('button', { name: 'Submit for approval' }),
    ).toBeDisabled()
    api.setScenario({})
    await userEvent.click(checkReceipt)
    expect(
      await screen.findByText(
        'No receipt found. Refresh the preview before submitting again.',
      ),
    ).toBeVisible()
    expect(accepted).not.toHaveBeenCalled()
    expect((await api.get('processes', process.id)).startDate).toBe(
      process.startDate,
    )
  })
})
