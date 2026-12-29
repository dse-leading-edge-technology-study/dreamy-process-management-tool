import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ApiProvider, type Change } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { ProposalDetails } from './ProposalDetails'
import { approvalRows } from './approvalRows'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('ja')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})

function show(proposal: Change) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <ProposalDetails proposal={proposal} />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}

async function resourceProposal(changes: Record<string, number>) {
  const master = await api.get('masters', 'resource-3')
  const definition = (await api.getMasterDefinitions()).find(
    (item) => item.kind === 'resource',
  )!
  const input = { ...master.values, ...changes }
  const draft = await api.update('masters', master.id, {
    version: master.version,
    values: input,
    schema: definition.fields,
  })
  const trial = await api.trialMaster(master.id, draft.version, input)
  return api.requestMasterPublication({
    masterId: master.id,
    version: draft.version,
    trialId: trial.id,
    reason: 'Adjust capacity',
    idempotencyKey: crypto.randomUUID(),
  })
}

it('compares effective capacity once before and after approval without exposing draft metadata', async () => {
  const pending = await resourceProposal({ capacity: 8 })
  const original = structuredClone(pending)
  const assertCapacity = (proposal: Change) => {
    const view = show(proposal)
    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows).toHaveLength(2)
    expect(
      within(rows[1])
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['作業班 3', '有効工数', '未設定', '8 h'])
    view.unmount()
  }
  assertCapacity(pending)
  expect(pending).toEqual(original)
  expect((await api.get('resources', 'resource-3')).capacity).toBeNull()
  await api.decideChange({
    changeId: pending.id,
    version: pending.version,
    decision: 'approve',
    reason: 'Verified',
  })
  assertCapacity(await api.get('changes', pending.id))
  expect((await api.get('resources', 'resource-3')).capacity).toBe(8)
})

it('retains master-only settings together with the effective resource changes, including zero', async () => {
  const pending = await resourceProposal({
    capacity: 0,
    utilization: 80,
    parallelism: 2,
  })
  const rows = approvalRows(pending, 'ja')
  expect(rows.map((row) => [row.field, row.after])).toEqual([
    ['values.parallelism', 2],
    ['values.utilization', 80],
    ['capacity', 0],
  ])
})

it.each([
  ['ja', '機種（標準）', '機種（テンプレート）'],
  ['en', 'Model (standard)', 'Machine type (template)'],
] as const)(
  'keeps both model values distinguishable in %s, including older proposals',
  async (language, standard, template) => {
    await i18n.changeLanguage(language)
    const project = await api.get('projects', 'project-1')
    const preview = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
      templateId: 'template-standard',
      startDate: '2027-01-11',
      policy: 'preserve-manual',
      conditions: { model: 'A-100', machineType: 'B-200', quantity: 1 },
    })
    const pending = await api.applyGeneration({
      previewId: preview.id,
      reason: 'Check model',
      idempotencyKey: crypto.randomUUID(),
    })
    expect(pending.generationDetails?.inputNames?.machineType.ja).toBe('機種')
    for (const inputNames of [
      pending.generationDetails?.inputNames,
      undefined,
    ]) {
      const view = show({
        ...pending,
        generationDetails: { ...pending.generationDetails!, inputNames },
      })
      for (const [name, value] of [
        [standard, 'A-100'],
        [template, 'B-200'],
      ]) {
        const fields = screen.getAllByRole('cell', { name })
        expect(fields).toHaveLength(3)
        for (const field of fields)
          expect(field.closest('tr')).toHaveTextContent(value)
      }
      expect(
        screen.queryByRole('cell', { name: /^(属性|Attributes)$/ }),
      ).toBeNull()
      view.unmount()
    }
  },
)

it.each([
  ['ja', '標準工程', '標準カレンダー', 'いいえ'],
  ['en', 'Standard process template', 'Standard calendar', 'No'],
] as const)(
  'presents names and booleans in generated comparisons in %s',
  async (language, template, calendar, no) => {
    await api.savePreferences({
      ...(await api.getPreferences()),
      locale: language,
    })
    await i18n.changeLanguage(language)
    const project = await api.get('projects', 'project-1')
    const preview = await api.trialGeneration({
      projectId: project.id,
      baseVersion: project.version,
      templateId: 'template-standard',
      startDate: '2027-01-11',
      policy: 'preserve-manual',
      conditions: { quantity: 1 },
    })
    const original = structuredClone(preview)
    show(preview)
    const table = screen.getByRole('table')
    expect(table).not.toHaveTextContent(
      /generationKey|template-standard|calendar-standard|user-local|\[|true|false/,
    )
    for (const name of [
      template,
      calendar,
      'Workspace User',
      project.names[language],
      no,
    ])
      expect(
        (await within(table).findAllByRole('cell', { name })).length,
      ).toBeGreaterThanOrEqual(3)
    expect(table).not.toHaveTextContent(
      /生成元|Generation key|template-standard|calendar-standard|user-local|\[|true|false/,
    )
    expect(preview).toEqual(original)
  },
)
it('resolves resource calendars and shows a safe fallback for unknown references', async () => {
  const proposal = await resourceProposal({ capacity: 2 })
  const resource = proposal.diffs.find((row) => row.resource === 'resources')!
  resource.before = {
    ...resource.before!,
    calendarId: 'inaccessible-calendar',
  } as typeof resource.before
  show(proposal)
  const table = screen.getByRole('table')
  expect(await within(table).findByText('標準カレンダー')).toBeVisible()
  expect(table).toHaveTextContent('名称未確認')
  expect(table).not.toHaveTextContent(/calendar-standard|inaccessible-calendar/)
})

it('identifies personal leave and the exact holiday and overtime dates in a calendar request', async () => {
  const calendar = await api.get('masters', 'calendar-standard')
  const draft = await api.update('masters', calendar.id, {
    version: calendar.version,
    holidays: [...calendar.holidays, '2027-01-01'],
    calendarDetails: {
      importHolidays: true,
      holidayNames: { '2027-01-01': { ja: '元日', en: "New Year's Day" } },
      leave: [
        { date: '2027-01-21', resourceId: 'resource-person-1', name: '有休' },
      ],
      workingDates: ['2027-01-23'],
      overtime: { '2027-01-23': 2 },
    },
  })
  const trial = await api.trialMaster(calendar.id, draft.version, {})
  show(
    await api.requestMasterPublication({
      masterId: calendar.id,
      version: draft.version,
      trialId: trial.id,
      reason: '勤務日を変更',
      idempotencyKey: crypto.randomUUID(),
    }),
  )
  const table = screen.getByRole('table')
  expect(await within(table).findByText(/佐藤 一郎/)).toBeVisible()
  expect(table).toHaveTextContent('2027-01-01 · 休日 · 日本語名称')
  expect(table).toHaveTextContent('2027-01-23 · 残業時間')
  expect(table).toHaveTextContent('個人休暇')
  expect(table).toHaveTextContent('取り込んで休日にする')
  expect(table).not.toHaveTextContent(
    /resource-person|calendarDetails|resourceId/,
  )
})
