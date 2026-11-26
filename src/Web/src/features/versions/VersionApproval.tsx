import { Link } from 'react-router-dom'
import type { Version } from '../../shared/api'
import { useEntity, useSession } from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'

function useVersionApproval(version: Version) {
  const change = useEntity('changes', version.changeId ?? undefined)
  const session = useSession()
  const actorId =
    version.approvedBy ??
    (change.data?.status === 'approved' ? change.data.decidedBy : null)
  return {
    actorName:
      version.approvedByName ??
      (change.data?.status === 'approved' && change.data.decidedBy === actorId
        ? change.data.decidedByName
        : null) ??
      (session.data?.user?.id === actorId ? session.data.user.name : null),
    decisionAt:
      version.approvedAt ||
      (change.data?.status === 'approved' ? change.data.decidedAt : null),
    pending: change.isPending && Boolean(version.changeId),
    status: change.data?.status,
  }
}

export function VersionApproval({ version }: { version: Version }) {
  const approval = useVersionApproval(version)
  const { t } = useTranslation('versions')
  const label =
    approval.actorName ??
    (approval.status === 'pending' ? t('pending') : t('actorUnavailable'))
  return version.changeId ? (
    <Link to={`/approvals?status=all&proposal=${version.changeId}`}>
      {label}
    </Link>
  ) : (
    <>{approval.actorName ?? '—'}</>
  )
}

export function VersionApprovalTime({ version }: { version: Version }) {
  const approval = useVersionApproval(version)
  const display = useDisplayPreferences()
  const { t } = useTranslation('versions')
  return approval.decisionAt ? (
    <time dateTime={approval.decisionAt}>
      {display.formatDateTime(approval.decisionAt)}
    </time>
  ) : (
    <>{approval.pending ? t('loading') : '—'}</>
  )
}
