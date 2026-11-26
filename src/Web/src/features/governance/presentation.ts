import type { Change, User } from '../../shared/api'

export function proposalTitle(
  proposal: Change,
  locale: string,
  fallback: string,
) {
  const subject =
    typeof proposal.subject === 'string'
      ? proposal.subject
      : proposal.subject?.[locale === 'en' ? 'en' : 'ja'] ||
        proposal.subject?.ja
  return proposal.reason.trim() || subject?.trim() || fallback
}

export function requesterName(
  proposal: Change,
  user: User | null | undefined,
  unavailable: string,
) {
  return (
    proposal.requestedByName?.trim() ||
    (user?.id === proposal.requestedBy ? user.name : unavailable)
  )
}
