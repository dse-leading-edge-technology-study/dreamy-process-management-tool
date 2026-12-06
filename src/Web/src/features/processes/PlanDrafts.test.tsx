import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
import { ApiProvider, invalidateFresh } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { PlanDrafts } from './PlanDrafts'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
function setup() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
  render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <PlanDrafts
          projectId="project-1"
          selectedIds={[]}
          onSelectionChange={() => undefined}
        />
      </ApiProvider>
    </QueryClientProvider>,
  )
  return client
}
async function open() {
  await userEvent.click(screen.getByRole('button', { name: 'Plan drafts' }))
}
async function promote() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Promote plan draft' }),
  )
  const dialog = screen.getByRole('dialog', { name: 'Promote plan draft' })
  await userEvent.type(
    within(dialog).getByLabelText(/Reason for change/),
    'Reviewed delivery option',
  )
  const submit = within(dialog).getByRole('button', {
    name: i18n.t('processes:requestPromotion'),
  })
  await waitFor(() => expect(submit).toBeEnabled())
  return { dialog, submit }
}
describe('named planning drafts', () => {
  it.each(['approve', 'return'] as const)(
    'creates, edits, shares and freezes pending promotion, then handles %s',
    async (decision) => {
      const original = await api.get('processes', 'process-1-5')
      const preferences = await api.getPreferences()
      await api.savePreferences({ ...preferences, dateFormat: 'dd/MM/yyyy' })
      const policy = await api.getPlanDraftPolicy(original.projectId)
      const client = setup()
      await open()
      const create = await screen.findByRole('button', {
        name: 'Create plan draft',
      })
      await waitFor(() => expect(create).toBeEnabled())
      await userEvent.click(create)
      await userEvent.type(
        screen.getByLabelText(/Draft name/, {
          selector: 'input, select, textarea',
        }),
        'Delivery option',
      )
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await userEvent.click(
        await screen.findByRole('button', { name: 'Edit plan draft' }),
      )
      fireEvent.change(
        screen.getByLabelText(
          `${i18n.t('processes:startDate')}: ${original.name}`,
          {
            exact: false,
            selector: 'input',
          },
        ),
        { target: { value: '2026-11-20' } },
      )
      fireEvent.change(
        screen.getByLabelText(
          `${i18n.t('processes:endDate')}: ${original.name}`,
          {
            exact: false,
            selector: 'input',
          },
        ),
        { target: { value: '2026-11-23' } },
      )
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Edit plan draft' }),
        ).not.toBeInTheDocument(),
      )
      expect((await api.get('processes', original.id)).startDate).toBe(
        original.startDate,
      )
      await userEvent.click(
        screen.getByRole('button', { name: 'Share plan draft' }),
      )
      const person = policy.assignees[0]
      await userEvent.click(screen.getByRole('checkbox', { name: person.name }))
      await userEvent.type(
        screen.getByLabelText(/Reason for change/),
        'Share delivery option',
      )
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Share plan draft' }),
        ).not.toBeInTheDocument(),
      )
      expect(
        (await api.listPlanDrafts(original.projectId))[0].sharedWith,
      ).toContain(person.id)
      const { dialog, submit } = await promote()
      expect(
        within(dialog).getByRole('columnheader', { name: 'Before' }),
      ).toBeInTheDocument()
      expect(
        within(dialog).getByText('20/11/2026 – 23/11/2026'),
      ).toBeInTheDocument()
      await userEvent.click(submit)
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Promote plan draft' }),
        ).not.toBeInTheDocument(),
      )
      const change = (
        await api.list('changes', { projectId: original.projectId })
      ).items.find((change) => change.kind === 'draft-promotion')!
      expect(change.status).toBe('pending')
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Edit plan draft' }),
        ).toBeDisabled(),
      )
      expect(
        screen.getByRole('cell', { name: i18n.t('processes:pending') }),
      ).toBeInTheDocument()
      expect((await api.get('processes', original.id)).startDate).toBe(
        original.startDate,
      )
      await api.decideChange({
        changeId: change.id,
        version: change.version,
        decision,
        reason: 'Approved option',
      })
      expect((await api.get('processes', original.id)).startDate).toBe(
        decision === 'approve' ? '2026-11-20' : original.startDate,
      )
      await invalidateFresh(client, { queryKey: ['workspace'] })
      const edit = screen.getByRole('button', { name: 'Edit plan draft' })
      if (decision === 'approve') expect(edit).toBeDisabled()
      else await waitFor(() => expect(edit).toBeEnabled())
    },
  )
  it('does not resend unknown promotions and requires explicit comparison refresh after no receipt', async () => {
    const project = await api.get('projects', 'project-1')
    await api.createPlanDraft({
      projectId: project.id,
      baseVersion: project.version,
      name: 'Receipt option',
      description: '',
    })
    setup()
    await open()
    const { submit } = await promote()
    api.setScenario({ failure: 'unknown' })
    await userEvent.click(submit)
    const receipt = await screen.findByRole('button', { name: 'Check receipt' })
    expect(submit).toBeDisabled()
    api.setScenario({})
    await userEvent.click(receipt)
    await screen.findByText(
      'No receipt found. Refresh the preview before submitting again.',
    )
    expect(
      (await api.list('changes', { projectId: project.id })).items.filter(
        (change) => change.kind === 'draft-promotion',
      ),
    ).toHaveLength(0)
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh comparison' }),
    )
    await waitFor(() => expect(submit).toBeEnabled())
    expect(screen.getByLabelText(/Reason for change/)).toHaveValue(
      'Reviewed delivery option',
    )
  })
})
