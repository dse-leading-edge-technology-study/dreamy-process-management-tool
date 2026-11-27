import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type Change, type Process } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { addDays } from '../../shared/lib/dateOnly'
import { i18n, registerNamespace } from '../../shared/i18n'
import { processes } from '../../pages/processes/messages'
import { processDetail } from '../../pages/process-detail/messages'
import {
  publishTestAttributes,
  renderProcessTest,
  type ProcessTestApi,
} from './process.test.fixture'
import { ChangeDialog } from './ChangeDialog'

let api: ProcessTestApi
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace('processes', processes)
  registerNamespace('processDetail', processDetail)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await api.dispose()
})
async function choose(label: string, option: string) {
  await userEvent.click(
    screen.getByRole('button', { name: new RegExp(`${label}$`) }),
  )
  await userEvent.click(
    (await screen.findAllByRole('option', { name: option }))[0],
  )
}
function setup(records: Process[]) {
  const accepted = vi.fn<(change: Change) => void>(),
    closed = vi.fn()
  renderProcessTest(
    api,
    <ChangeDialog
      projectId="project-1"
      processes={records}
      onAccepted={accepted}
      onClose={closed}
    />,
  )
  return { accepted, closed }
}
async function preview() {
  await userEvent.type(
    screen.getByLabelText(/Reason for change/),
    'Inspection planning adjustment',
  )
  await userEvent.click(screen.getByRole('button', { name: 'Refresh preview' }))
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Submit for approval' }),
    ).toBeEnabled(),
  )
}

describe('bulk approval interactions', () => {
  it.each([
    'status',
    'assigneeIds',
    'resourceIds',
    'responsibleId',
    'barColor',
    'qa-approved',
    'qa-date',
    'qa-number',
    'qa-select',
    'qa-text',
  ])(
    'previews and submits %s using metadata and preserves canonical values until approval',
    async (field) => {
      const metadata = await publishTestAttributes(api)
      const original = await api.get('processes', 'process-1-5')
      const record = await api.update('processes', original.id, {
        version: original.version,
        attributes: {
          ...original.attributes,
          'qa-approved': false,
          'qa-date': '2026-11-12',
          'qa-number': 0,
          'qa-select': 'normal',
          'qa-text': 'Not inspected',
        },
      })
      const { accepted } = setup([record])
      await choose('Change method', 'Attribute change')
      const definition = metadata.attributes.find(
        (attribute) => attribute.id === field,
      )
      const label =
        definition?.names.en ||
        i18n.t(
          `processDetail:${field === 'assigneeIds' ? 'assignees' : field === 'resourceIds' ? 'resources' : field === 'responsibleId' ? 'owner' : field}`,
        )
      await choose('Change field', label)
      if (field === 'status') await choose('New value', 'Blocked')
      else if (field === 'assigneeIds') {
        const box = screen.getByRole('checkbox', {
          name: (metadata.assignees ?? [])[0].names.en,
        })
        await userEvent.click(box)
        await userEvent.click(box)
      } else if (field === 'resourceIds') {
        const resource = (
          await api.list('resources', { projectId: 'project-1' })
        ).items.find((resource) => !record.resourceIds.includes(resource.id))!
        const box = screen.getByRole('checkbox', { name: resource.names.en })
        await userEvent.click(box)
        await userEvent.click(box)
        await userEvent.click(box)
      } else if (field === 'responsibleId') {
        await choose('New value', (metadata.assignees ?? [])[0].names.en)
        await choose('New value', 'None')
      } else if (field === 'barColor')
        fireEvent.change(
          screen.getByLabelText('Bar color', { selector: 'input' }),
          { target: { value: '#33aa55' } },
        )
      else if (field === 'qa-approved') await choose('Reviewed', 'Yes')
      else if (field === 'qa-select') await choose('Priority', 'Urgent')
      else
        fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), {
          target: {
            value:
              field === 'qa-date'
                ? '2026-11-20'
                : field === 'qa-number'
                  ? '3.25'
                  : 'Inspection complete',
          },
        })
      await preview()
      if (field === 'qa-select')
        expect(screen.getByText(/Priority: Urgent/)).toBeVisible()
      if (field === 'qa-approved')
        expect(screen.getByText(/Reviewed: Yes/)).toBeVisible()
      await userEvent.click(
        screen.getByRole('button', { name: 'Submit for approval' }),
      )
      await waitFor(() => expect(accepted).toHaveBeenCalled())
      const request = accepted.mock.calls[0][0]
      expect(request.status).toBe('pending')
      expect(request.diffs.some((diff) => diff.entityId === record.id)).toBe(
        true,
      )
      const canonical = await api.get('processes', record.id)
      expect(canonical.version).toBe(record.version)
      expect(canonical.attributes).toEqual(record.attributes)
      expect(canonical.resourceIds).toEqual(record.resourceIds)
      expect(canonical.responsibleId).toBe(record.responsibleId)
    },
  )

  it('validates explicit dates and dependency lag, preserves relative multi-moves, and confirms dirty cancellation', async () => {
    const first = await api.get('processes', 'process-1-3')
    const second = await api.get('processes', 'process-1-5')
    const { accepted, closed } = setup([first, second])
    await choose('Change method', 'By date')
    fireEvent.change(
      screen.getByLabelText(/Planned start/, { selector: 'input' }),
      { target: { value: '2026-11-29' } },
    )
    fireEvent.change(
      screen.getByLabelText(/Planned end/, { selector: 'input' }),
      { target: { value: '2026-11-01' } },
    )
    await userEvent.type(
      screen.getByLabelText(/Reason for change/),
      'Coordinate inspection',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh preview' }),
    )
    expect(
      screen.getAllByText(i18n.t('processDetail:invalidDate')).length,
    ).toBeGreaterThan(0)
    fireEvent.change(
      screen.getByLabelText(/Planned start/, { selector: 'input' }),
      { target: { value: addDays(first.startDate!, 3) } },
    )
    fireEvent.change(
      screen.getByLabelText(/Planned end/, { selector: 'input' }),
      { target: { value: addDays(first.endDate!, 4) } },
    )
    for (const key of [
      'cascade',
      'includeChildren',
      'skipHolidays',
      'excludeFixed',
      'aggregateParent',
    ]) {
      const box = screen.getByRole('checkbox', {
        name: i18n.t(`processDetail:${key}`),
      })
      await userEvent.click(box)
      if (key !== 'cascade' && key !== 'aggregateParent')
        await userEvent.click(box)
    }
    await userEvent.click(
      screen.getByRole('button', { name: 'Add dependency' }),
    )
    await choose('Change targets 1', second.name)
    await choose('Predecessor 1', first.name)
    await choose('Dependency type 1', 'Start → Start')
    fireEvent.change(screen.getByLabelText(/Lag.*1/), {
      target: { value: '1.5' },
    })
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh preview' }),
    )
    expect(
      screen.getByText(i18n.t('processDetail:invalidNumber')),
    ).toBeVisible()
    fireEvent.change(screen.getByLabelText(/Lag.*1/), {
      target: { value: '1' },
    })
    await userEvent.click(
      screen.getByRole('button', { name: 'Add dependency' }),
    )
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Remove dependency' }).at(-1)!,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(closed).not.toHaveBeenCalled()
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh preview' }),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Submit for approval' }),
      ).toBeEnabled(),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Submit for approval' }),
    )
    await waitFor(() => expect(accepted).toHaveBeenCalled())
    const result = accepted.mock.calls[0][0]
    expect(
      result.diffs.find((diff) => diff.entityId === first.id)?.after,
    ).toMatchObject({ startDate: addDays(first.startDate!, 3) })
    expect(
      result.diffs.find((diff) => diff.entityId === second.id)?.after,
    ).toMatchObject({ startDate: addDays(second.startDate!, 3) })
    expect((await api.get('processes', second.id)).startDate).toBe(
      second.startDate,
    )
  })

  it('recovers an accepted but lost response through its receipt, retaining values after a receipt read failure', async () => {
    const record = await api.get('processes', 'process-1-5')
    const submit = api.submitChange.bind(api)
    vi.spyOn(api, 'submitChange').mockImplementationOnce(async (input) => {
      await submit(input)
      throw new ApiError({
        type: 'urn:test:unknown',
        status: 503,
        code: 'unknown-result',
        title: 'Unknown result',
        correlationId: crypto.randomUUID(),
      })
    })
    const { accepted } = setup([record])
    await userEvent.type(screen.getByLabelText(/Days to move/), '2')
    await preview()
    await userEvent.click(
      screen.getByRole('button', { name: 'Submit for approval' }),
    )
    const receipt = await screen.findByRole('button', { name: 'Check receipt' })
    vi.spyOn(api, 'getOperationReceipt').mockRejectedValueOnce(
      new ApiError({
        type: 'urn:test:network',
        status: 503,
        code: 'network-error',
        title: 'Receipt temporarily unavailable',
        correlationId: crypto.randomUUID(),
      }),
    )
    await userEvent.click(receipt)
    expect(screen.getByLabelText(/Reason for change/)).toHaveValue(
      'Inspection planning adjustment',
    )
    expect(accepted).not.toHaveBeenCalled()
    await userEvent.click(receipt)
    await waitFor(() =>
      expect(accepted).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'pending' }),
      ),
    )
    expect(api.submitChange).toHaveBeenCalledTimes(1)
    expect((await api.get('processes', record.id)).startDate).toBe(
      record.startDate,
    )
  })
})
