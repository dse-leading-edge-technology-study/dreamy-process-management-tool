import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceDatabase } from './database'
import type { ProcessEntryPolicy } from './types'
import { createStubApi } from './stub'
import { processEntryPolicy, validateProposedEntries } from './integrity'

const open = () => createStubApi({ databaseName: crypto.randomUUID() })
let api: ReturnType<typeof open>
afterEach(async () => api.dispose())

it('assigns blank codes within a project and prevents a collision during restore', async () => {
  api = open()
  const original = await api.get('processes', 'process-1-3')
  const replacement = await api.get('processes', 'process-1-4')
  const other = await api.get('processes', 'process-2-3')
  const updateCode = (row: typeof original, code: string) =>
    api.update('processes', row.id, { version: row.version, code })
  const one = await updateCode(original, ' ')
  const two = await updateCode(replacement, '')
  expect(one.code).toBe('P-0001')
  expect(two.code).toBe('P-0002')
  expect((await updateCode(other, one.code)).code).toBe(one.code)
  expect((await updateCode(two, two.code)).code).toBe(two.code)
  const deleted = await api.delete('processes', one.id, one.version)
  await updateCode(await api.get('processes', two.id), ' ' + one.code + ' ')
  await expect(
    api.restore('processes', deleted.id, deleted.version),
  ).rejects.toMatchObject({
    problem: {
      code: 'duplicate-process-code',
      errors: { code: [replacement.name] },
    },
  })
  expect((await api.get('processes', two.id)).dependencies).not.toContain(
    one.id,
  )
})

it('rejects inconsistent completion even if the editor is bypassed', async () => {
  api = open()
  const row = await api.get('processes', 'process-1-3')
  for (const [status, progress, actualEndDate, code] of [
    ['completed', 100, null, 'completion-date-required'],
    ['completed', 0, row.endDate, 'completion-progress'],
    ['not-started', 100, null, 'progress-status'],
  ] as const) {
    await expect(
      api.update('processes', row.id, {
        version: row.version,
        status,
        progress,
        actualEndDate,
      }),
    ).rejects.toMatchObject({ problem: { code } })
  }
  expect(await api.get('processes', row.id)).toEqual(row)
})

async function configure(values: Partial<ProcessEntryPolicy>) {
  const name = crypto.randomUUID()
  const db = new WorkspaceDatabase(name)
  await db.initialize()
  const policy = (await db.all('masters')).find(
    (row) => row.kind === 'progress-policy',
  )!
  await db.put('masters', {
    ...policy,
    values: { ...policy.values, ...values },
  })
  db.close()
  api = createStubApi({ databaseName: name })
  expect((await api.getProcessMetadata('project-1')).entryPolicy).toMatchObject(
    values,
  )
  return api.get('processes', 'process-1-3')
}
it('blocks global code collisions without revealing a process from a different project', async () => {
  const row = await configure({ duplicateCode: 'all-projects' })
  const other = await api.get('processes', 'process-2-4')
  await expect(
    api.update('processes', row.id, { version: row.version, code: other.code }),
  ).rejects.toMatchObject({
    problem: { code: 'duplicate-process-code', errors: { code: [] } },
  })
  await api.update('processes', other.id, {
    version: other.version,
    code: 'P-0001',
  })
  expect(
    (await api.update('processes', row.id, { version: row.version, code: ' ' }))
      .code,
  ).toBe('P-0002')
})
it('requires an explicit non-blank code when configured', async () => {
  const row = await configure({ blankCode: 'require-code' })
  await expect(
    api.update('processes', row.id, { version: row.version, code: '  ' }),
  ).rejects.toMatchObject({ problem: { code: 'process-code-required' } })
})
it.each(['warn-status', 'keep-status'] as const)(
  'allows configured exceptions under %s',
  async (progressSync) => {
    const row = await configure({
      duplicateCode: 'warn-duplicate',
      blankCode: 'allow-blank',
      progressSync,
      completionDate: 'recommend-end',
    })
    const other = await api.get('processes', 'process-1-4')
    const empty = await api.update('processes', row.id, {
      version: row.version,
      code: ' ',
      progress: 100,
    })
    expect(empty).toMatchObject({
      code: '',
      status: 'not-started',
      progress: 100,
    })
    const saved = await api.update('processes', row.id, {
      version: empty.version,
      code: other.code,
      status: 'completed',
      progress: 0,
    })
    expect(saved).toMatchObject({
      code: other.code,
      status: 'completed',
      progress: 0,
      actualEndDate: null,
    })
  },
)
it('keeps the completion date requirement independent of the warning-only status rule', async () => {
  const row = await configure({ progressSync: 'warn-status' })
  await expect(
    api.update('processes', row.id, {
      version: row.version,
      status: 'completed',
    }),
  ).rejects.toMatchObject({ problem: { code: 'completion-date-required' } })
})

async function generate(idempotencyKey = 'generation-integration') {
  const project = await api.get('projects', 'project-1')
  const preview = await api.trialGeneration({
    projectId: project.id,
    baseVersion: project.version,
    startDate: '2026-12-01',
    policy: 'preserve-manual',
  })
  return api.applyGeneration({
    previewId: preview.id,
    reason: 'initial run',
    idempotencyKey,
  })
}
const approve = (change: { id: string; version: number }) =>
  api.decideChange({
    changeId: change.id,
    version: change.version,
    decision: 'approve',
    reason: 'reviewed',
  })

it('reserves existing manual codes before the generation preview and keeps them unique after approval', async () => {
  api = open()
  const row = await api.get('processes', 'process-1-3')
  await api.update('processes', row.id, { version: row.version, code: 'GEN-1' })
  const proposal = await generate()
  const generated = proposal.diffs.map(
    (diff) => (diff.after as { code: string }).code,
  )
  expect(generated).not.toContain('GEN-1')
  expect(new Set(generated).size).toBe(3)
  await approve(proposal)
  const codes = (
    await api.list('processes', { projectId: row.projectId })
  ).items.map((process) => process.code)
  expect(new Set(codes).size).toBe(codes.length)
  expect(codes).toEqual(expect.arrayContaining(generated))
  const latest = await api.get('projects', row.projectId)
  const again = await api.trialGeneration({
    projectId: row.projectId,
    baseVersion: latest.version,
    startDate: '2026-12-14',
    policy: 'replace-generated',
  })
  expect(
    again.diffs.map((diff) => (diff.after as { code: string }).code),
  ).toEqual(generated)
})

it('rechecks all proposed codes in one transaction when another project has reserved a number after submission', async () => {
  await configure({ duplicateCode: 'all-projects' })
  const pending = await generate()
  const other = await api.get('processes', 'process-2-3')
  const reserved = (pending.diffs.at(-1)!.after as { code: string }).code
  await api.update('processes', other.id, {
    version: other.version,
    code: reserved,
  })
  await expect(approve(pending)).rejects.toMatchObject({
    problem: { code: 'duplicate-process-code', errors: { code: [] } },
  })
  expect((await api.get('changes', pending.id)).status).toBe('pending')
  expect((await api.list('processes', { projectId: 'project-1' })).total).toBe(
    5,
  )
  const retried = await generate('recalculated')
  expect(
    retried.diffs.map((diff) => (diff.after as { code: string }).code),
  ).not.toContain(reserved)
})

it('shows the reopening in the actual release preview and does not leave a completed row without an end date', async () => {
  api = open()
  const row = await api.get('processes', 'process-1-3')
  const completed = await api.update('processes', row.id, {
    version: row.version,
    status: 'completed',
    progress: 100,
    actualStartDate: row.startDate,
    actualEndDate: row.endDate,
  })
  const project = await api.get('projects', row.projectId)
  const preview = await api.previewActualRelease({
    projectId: row.projectId,
    processId: row.id,
    version: completed.version,
    baseVersion: project.version,
    reason: 'correct a mistaken completion',
  })
  expect(preview.diffs[0].after).toMatchObject({
    status: 'in-progress',
    progress: 100,
    actualEndDate: null,
  })
  const pending = await api.submitChange({
    previewId: preview.id,
    reason: 'correct a mistaken completion',
    idempotencyKey: 'release-completion',
  })
  await approve(pending)
  expect(await api.get('processes', row.id)).toMatchObject({
    status: 'in-progress',
    progress: 100,
    actualEndDate: null,
  })
})

it('validates the reviewed set as a whole without altering or auto-numbering proposal contents', async () => {
  api = open()
  const a = await api.get('processes', 'process-1-3')
  const b = await api.get('processes', 'process-1-4')
  const policy = processEntryPolicy([])
  const swap = [
    {
      resource: 'processes' as const,
      entityId: a.id,
      before: a,
      after: { ...a, code: b.code },
    },
    {
      resource: 'processes' as const,
      entityId: b.id,
      before: b,
      after: { ...b, code: a.code },
    },
  ]
  expect(() => validateProposedEntries(swap, [a, b], policy)).not.toThrow()
  swap[1].after.code = ' ' + b.code + ' '
  expect(() => validateProposedEntries(swap, [a, b], policy)).toThrow(
    'duplicate-process-code',
  )
  swap[1].after.code = ' '
  expect(() => validateProposedEntries(swap, [a, b], policy)).toThrow(
    'process-code-required',
  )
  expect(swap[1].after.code).toBe(' ')
  swap[1].after.code = a.code
  swap[1].after.status = 'completed'
  swap[1].after.progress = 100
  expect(() => validateProposedEntries(swap, [a, b], policy)).toThrow(
    'completion-date-required',
  )
})

it('shares the catalog and process list across patch validations and still checks every edit', async () => {
  api = open()
  const projectId = 'project-4'
  const project = await api.get('projects', projectId)
  const rows = (await api.list('processes', { projectId })).items
    .filter((row) => !row.fixed && !row.actualStartDate && !row.actualEndDate)
    .slice(0, 12)
  expect(rows).toHaveLength(12)
  const request = {
    projectId,
    baseVersion: project.version,
    reason: 'Set the color of the selected processes',
    edits: [],
    aggregateParent: false,
    patches: rows.map((row) => ({
      processId: row.id,
      changes: { barColor: '#3366aa' },
    })),
  }
  const all = vi.spyOn(WorkspaceDatabase.prototype, 'all')
  try {
    const preview = await api.previewChange(request)
    expect(preview.diffs.map((row) => row.entityId)).toEqual(
      rows.map((row) => row.id),
    )
    const reads = (resource: string) =>
      all.mock.calls.filter(([key]) => key === resource).length
    // Count the access refresh and the calendar lookup as well as validation.
    expect(reads('processes')).toBe(1)
    expect(reads('masters')).toBeLessThanOrEqual(3)
  } finally {
    all.mockRestore()
  }
  // A bad patch at the end must still reject the preview, without applying
  // the valid color changes that preceded it.
  await expect(
    api.previewChange({
      ...request,
      patches: [
        ...request.patches.slice(0, -1),
        { processId: rows.at(-1)!.id, changes: { status: 'completed' } },
      ],
    }),
  ).rejects.toMatchObject({ problem: { code: 'completion-date-required' } })
  expect((await api.get('processes', rows[0].id)).barColor).toBe(
    rows[0].barColor,
  )
})

it('refreshes global reservations between previews without disclosing hidden project names', async () => {
  const databaseName = crypto.randomUUID()
  api = createStubApi({ databaseName, scenario: { projectIds: ['project-1'] } })
  const project = await api.get('projects', 'project-1')
  const row = await api.get('processes', 'process-1-3')
  const preview = () =>
    api.previewChange({
      projectId: project.id,
      baseVersion: project.version,
      reason: 'Color',
      edits: [],
      aggregateParent: false,
      patches: [{ processId: row.id, changes: { barColor: '#3366aa' } }],
    })
  await expect(preview()).resolves.toMatchObject({
    diffs: [{ entityId: row.id }],
  })
  const db = new WorkspaceDatabase(databaseName)
  try {
    const policy = (await db.read('masters', 'master-progress-policy'))!
    const hidden = (await db.read('processes', 'process-2-4'))!
    await db.put('processes', { ...hidden, code: row.code })
    await db.put('masters', {
      ...policy,
      values: { ...policy.values, duplicateCode: 'all-projects' },
    })
    await expect(preview()).rejects.toMatchObject({
      problem: { code: 'duplicate-process-code', errors: { code: [] } },
    })
  } finally {
    db.close()
  }
})
