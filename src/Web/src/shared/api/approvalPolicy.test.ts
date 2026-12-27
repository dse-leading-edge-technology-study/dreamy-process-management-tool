import 'fake-indexeddb/auto'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { createStubApi } from './stub'
import type { Master, Change } from './types'
import { approvalAccess } from './approvalPolicy'
import { syntheticUser } from './seed'

let api: ReturnType<typeof createStubApi>
const now = (iso: string) => vi.setSystemTime(new Date(iso))
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  now('2026-11-01T10:00:00Z')
  api = createStubApi({ databaseName: crypto.randomUUID() })
})
afterEach(async () => {
  vi.useRealTimers()
  await api.dispose()
})

const other = 'resource-person-1'
const actor = 'user-local'
const values = {
  target: 'schedule',
  approverId: other,
  delegateId: actor,
  delegateFrom: '2026-11-02',
  delegateTo: '2026-11-04',
}
const assign = async (settings: Master['values']) => {
  const row = await api.get('masters', 'master-approval')
  return api.update('masters', row.id, {
    version: row.version,
    values: { ...row.values, ...settings },
  })
}
async function publish(draft: Master) {
  const trial = await api.trialMaster(draft.id, draft.version, {})
  expect(trial.errors).toEqual({})
  const pending = await api.requestMasterPublication({
    masterId: draft.id,
    version: draft.version,
    trialId: trial.id,
    reason: 'Reviewed',
    idempotencyKey: crypto.randomUUID(),
  })
  return decide(pending)
}
async function submit() {
  const project = await api.get('projects', 'project-1')
  const preview = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    reason: 'Review',
    edits: [
      {
        processId: 'process-1-3',
        startDate: '2026-12-01',
        endDate: '2026-12-02',
      },
    ],
  })
  return api.submitChange({
    previewId: preview.id,
    reason: 'Move',
    idempotencyKey: crypto.randomUUID(),
  })
}
function decide(change: Change, decision: 'approve' | 'return' = 'approve') {
  return api.decideChange({
    changeId: change.id,
    version: change.version,
    reason: 'Reviewed',
    decision,
  })
}

it('exposes only one searchable approver and rejects invalid, non-user or out-of-order settings', async () => {
  const all = await api.getMasterDefinitions()
  const settings = all.find((row) => row.kind === 'approval')!
  expect(
    settings.fields.filter((field) => field.names.ja === '承認者'),
  ).toHaveLength(1)
  for (const field of ['approverId', 'delegateId']) {
    const input = settings.fields.find((row) => row.id === field)!
    expect(input.type).toBe('select')
    expect(input.options).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: other,
          names: expect.objectContaining({ ja: '佐藤 一郎' }),
        }),
      ]),
    )
  }
  expect(
    all
      .find((row) => row.kind === 'calendar')!
      .fields.find((row) => row.id === 'resourceId')?.options?.length,
  ).toBeGreaterThan(1)
  for (const [key, value, code] of [
    ['approverId', 'unknown', 'approval-person'],
    ['approverId', 'calendar-standard', 'approval-person'],
    ['delegateId', 'unknown', 'approval-delegate'],
    ['delegateId', other, 'approval-delegate'],
    ['delegateFrom', '2026-11-05', 'approval-period'],
    ['delegateTo', null, 'approval-period'],
    ['target', 'invalid', 'approval-target'],
  ] as const) {
    await expect(assign({ ...values, [key]: value })).rejects.toMatchObject({
      problem: { status: 422, code },
    })
  }
})
it('ignores drafts, enforces published assignments and rechecks both inclusive boundaries when deciding', async () => {
  const pending = await submit()
  const draft = await assign(values)
  const read = () => api.get('changes', pending.id)
  expect((await read()).policy?.canApprove).toBe(true)
  await publish(draft)
  expect((await read()).policy).toMatchObject({
    canApprove: false,
    canReturn: false,
  })
  for (const decision of ['approve', 'return'] as const)
    await expect(decide(pending, decision)).rejects.toMatchObject({
      problem: { status: 403 },
    })
  now('2026-11-01T15:00:00Z')
  expect((await read()).policy?.canApprove).toBe(true)
  const listed = await api.list('changes', { projectId: pending.projectId })
  expect(
    listed.items.find((row) => row.id === pending.id)?.policy?.canReturn,
  ).toBe(true)
  now('2026-11-04T14:59:59Z')
  const opened = await read()
  expect(opened.policy?.canApprove).toBe(true)
  now('2026-11-04T15:00:00Z')
  await expect(decide(opened)).rejects.toMatchObject({
    problem: { status: 403 },
  })
  expect((await read()).status).toBe('pending')
})
it('retains the actual actor and principal and never elevates a non-approver', async () => {
  await publish(await assign({ ...values, allowReturn: false }))
  now('2026-11-02T00:00:00Z')
  const pending = await submit()
  api.setScenario({ roles: ['employee'] })
  await expect(decide(pending)).rejects.toMatchObject({
    problem: { status: 403 },
  })
  api.setScenario({})
  await expect(decide(pending, 'return')).rejects.toMatchObject({
    problem: { status: 403 },
  })
  await decide(pending)
  expect(await api.get('changes', pending.id)).toMatchObject({
    status: 'approved',
    decidedBy: actor,
    delegation: {
      principalId: other,
      principalName: '佐藤 一郎',
      policyId: 'master-approval',
    },
  })
})
it('keeps the principal eligible and scopes named assignments to the configured operation', async () => {
  const row = await api.get('masters', 'master-approval')
  const rules = [{ ...row, values }]
  const people = new Map([
    [other, 'Other'],
    [actor, 'Workspace User'],
  ])
  const access = (kind: Change['kind'], id: string) =>
    approvalAccess(kind, { ...syntheticUser, id }, rules, people, 'Asia/Tokyo')
  expect(access('schedule', other).policy.canApprove).toBe(true)
  expect(access('schedule', actor).policy.canApprove).toBe(false)
  expect(access('generation', actor).policy.canApprove).toBe(true)
})

it('allows a named non-admin to assign and clear only their own delegation with revision checks', async () => {
  await publish(
    await assign({ target: 'schedule', approverId: actor, allowReturn: false }),
  )
  api.setScenario({
    roles: ['employee', 'approver'],
    basicRoles: ['contributor'],
  })
  const { rules, candidates } = await api.getMyApprovalDelegations()
  expect(rules).toHaveLength(1)
  expect(candidates.map((item) => item.id)).toContain(other)
  expect(candidates.map((item) => item.id)).not.toContain(actor)
  const rule = rules[0]
  expect(rule).toMatchObject({
    delegate: null,
    locked: null,
    targetNames: { ja: '日程変更' },
  })
  const delegate = { userId: other, from: '2026-11-01', through: '2026-11-03' }
  const input = {
    policyId: rule.id,
    version: rule.version,
    delegate,
    approverId: other,
    allowReturn: true,
    target: 'all',
  }
  const saved = await api.setMyApprovalDelegate(input)
  expect((await api.getMyApprovalDelegations()).rules[0]).toMatchObject({
    version: saved.version,
    delegate,
  })
  expect((await api.get('masters', rule.id)).values).toMatchObject({
    target: 'schedule',
    approverId: actor,
    allowReturn: false,
    delegateId: other,
  })
  await expect(api.setMyApprovalDelegate(input)).rejects.toMatchObject({
    problem: { status: 412 },
  })
  await api.setMyApprovalDelegate({
    policyId: rule.id,
    version: saved.version,
    delegate: null,
  })
  expect((await api.getMyApprovalDelegations()).rules[0].delegate).toBeNull()
})
it('denies assigned delegates, other principals and guests the right to reassign a rule', async () => {
  await publish(await assign(values))
  now('2026-11-02T10:00:00Z')
  const row = await api.get('masters', 'master-approval')
  const input = { policyId: row.id, version: row.version, delegate: null }
  expect((await api.getMyApprovalDelegations()).rules).toEqual([])
  await expect(api.setMyApprovalDelegate(input)).rejects.toMatchObject({
    problem: { status: 403 },
  })
  api.setScenario({ roles: ['approver', 'guest'] })
  await expect(api.getMyApprovalDelegations()).rejects.toMatchObject({
    problem: { status: 403 },
  })
  await expect(api.setMyApprovalDelegate(input)).rejects.toMatchObject({
    problem: { status: 403 },
  })
})
it('denies self service under administrator-only rules and while an administrator is editing', async () => {
  await publish(
    await assign({
      target: 'schedule',
      approverId: actor,
      delegateAccess: 'admin-only',
    }),
  )
  const read = async () => (await api.getMyApprovalDelegations()).rules[0]
  const locked = await read()
  expect(locked.locked).toBe('admin-only')
  await expect(
    api.setMyApprovalDelegate({
      policyId: locked.id,
      version: locked.version,
      delegate: null,
    }),
  ).rejects.toMatchObject({ problem: { status: 403 } })
  await publish(await assign({ delegateAccess: 'principal-admin' }))
  await assign({ allowReturn: false })
  const draft = await read()
  expect(draft.locked).toBe('draft')
  await expect(
    api.setMyApprovalDelegate({
      policyId: draft.id,
      version: draft.version,
      delegate: null,
    }),
  ).rejects.toMatchObject({ problem: { status: 403 } })
})
it('rejects missing, unknown, same-user and out-of-order self-service delegates', async () => {
  await publish(await assign({ target: 'schedule', approverId: actor }))
  const [rule] = (await api.getMyApprovalDelegations()).rules
  for (const delegate of [
    { userId: actor, from: '2026-12-10', through: '2026-12-12' },
    { userId: '', from: '', through: '' },
    { userId: 'not-a-person', from: '2026-12-10', through: '2026-12-12' },
    { userId: other, from: '2026-12-10', through: '2026-12-09' },
  ]) {
    await expect(
      api.setMyApprovalDelegate({
        policyId: rule.id,
        version: rule.version,
        delegate,
      }),
    ).rejects.toMatchObject({ problem: { status: 422 } })
  }
  expect((await api.getMyApprovalDelegations()).rules[0]).toEqual(rule)
})
