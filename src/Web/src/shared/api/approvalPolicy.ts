import { dateOnly, toDateOnly } from '../lib/dateOnly'
import { problem } from './errors'
import type { Change, Master, MyApprovalRule, User } from './types'

export const approvalTargets = {
  all: { ja: 'すべて', en: 'All' },
  schedule: { ja: '日程変更', en: 'Schedule change' },
  generation: { ja: '工程生成', en: 'Process generation' },
  restore: { ja: '版の復元', en: 'Version restore' },
  master: { ja: 'マスタ公開', en: 'Master publication' },
  'actual-release': { ja: '実績解除', en: 'Actual release' },
  'draft-promotion': { ja: 'ドラフトの反映', en: 'Draft promotion' },
} satisfies Record<Change['kind'] | 'all', { ja: string; en: string }>

const principal = (values: Master['values']) =>
  values.approverId || values.approverIds
const target = (values: Master['values']) =>
  values.target || values.kind || 'all'

// Only the named principal can use the self-service endpoint. Delegates
// cannot re-delegate, and administrators edit policy via publication as usual.
export function ownApprovalRule(
  row: Master,
  user: User,
  people: ReadonlyMap<string, string>,
): MyApprovalRule | null {
  const values = row.values
  if (
    !user.roles.includes('approver') ||
    user.roles.includes('guest') ||
    row.kind !== 'approval' ||
    row.status !== 'published' ||
    row.deletedAt ||
    values.enabled === false ||
    principal(values) !== user.id
  )
    return null
  const key = String(target(values))
  if (!Object.hasOwn(approvalTargets, key)) return null
  const { delegateId, delegateFrom, delegateTo } = values
  const delegate =
    typeof delegateId === 'string' &&
    people.has(delegateId) &&
    typeof delegateFrom === 'string' &&
    typeof delegateTo === 'string'
      ? { userId: delegateId, from: delegateFrom, through: delegateTo }
      : null
  return {
    id: row.id,
    version: row.version,
    names: row.names,
    targetNames: approvalTargets[key as keyof typeof approvalTargets],
    delegate,
    locked:
      values.delegateAccess != null &&
      values.delegateAccess !== 'principal-admin'
        ? 'admin-only'
        : row.draft || row.draftValues
          ? 'draft'
          : delegateId && !delegate
            ? 'unavailable'
            : null,
  }
}

export function validateApproval(
  values: Master['values'],
  people: ReadonlyMap<string, string>,
) {
  const id = principal(values)
  if (
    values.delegateAccess != null &&
    !['principal-admin', 'admin-only'].includes(String(values.delegateAccess))
  )
    throw problem(422, 'approval-delegate-access')
  const { delegateId, delegateFrom, delegateTo } = values
  if (!Object.hasOwn(approvalTargets, String(target(values))))
    throw problem(422, 'approval-target')
  if (id != null && (typeof id !== 'string' || !people.has(id)))
    throw problem(422, 'approval-person')
  if (!delegateId && !delegateFrom && !delegateTo) return
  if (
    !id ||
    typeof delegateId !== 'string' ||
    delegateId === id ||
    !people.has(delegateId)
  )
    throw problem(422, 'approval-delegate')
  try {
    if (
      typeof delegateFrom !== 'string' ||
      typeof delegateTo !== 'string' ||
      dateOnly(delegateFrom) > dateOnly(delegateTo)
    )
      throw new RangeError()
  } catch {
    throw problem(422, 'approval-period')
  }
}

// Check the published assignment only. Draft edits cannot grant access to
// their author. A target-specific assignment takes precedence over "all".
export function approvalAccess(
  kind: Change['kind'],
  user: User,
  rules: Master[],
  people: ReadonlyMap<string, string>,
  timeZone: string,
) {
  const live = rules.filter(
    (row) =>
      row.kind === 'approval' &&
      row.status === 'published' &&
      !row.deletedAt &&
      row.values.enabled !== false,
  )
  const specific = live.filter((row) => target(row.values) === kind)
  const applicable = specific.length
    ? specific
    : live.filter((row) => target(row.values) === 'all')
  const assigned = applicable.filter((row) => principal(row.values))
  const own = assigned.find((row) => principal(row.values) === user.id)
  // Delegation is based on the workspace calendar, never the actor's display settings.
  const today = toDateOnly(new Date(), timeZone)
  const delegated =
    !own &&
    assigned.find(
      ({ values }) =>
        values.delegateId === user.id &&
        typeof values.delegateFrom === 'string' &&
        values.delegateFrom <= today &&
        typeof values.delegateTo === 'string' &&
        today <= values.delegateTo &&
        people.has(String(principal(values))),
    )
  const rule =
    own || delegated || (!assigned.length ? applicable[0] : undefined)
  const capable =
    user.roles.includes('approver') && !user.roles.includes('guest')
  const canApprove = capable && (assigned.length === 0 || !!rule)
  return {
    policy: {
      canApprove,
      canReturn: canApprove && rule?.values.allowReturn !== false,
      approveReasonRequired: rule?.values.reasonRequired !== false,
      returnReasonRequired: rule?.values.returnReasonRequired !== false,
    },
    delegation:
      canApprove && delegated
        ? {
            principalId: String(principal(delegated.values)),
            principalName: people.get(String(principal(delegated.values)))!,
            policyId: delegated.id,
          }
        : undefined,
  }
}
