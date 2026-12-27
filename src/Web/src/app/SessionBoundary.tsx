import { useEffect, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Navigate } from 'react-router-dom'
import { ApiError, useSession } from '../shared/api'
import { clearSession, openSessionChannel } from '../shared/api/hooks'
import { useTheme } from '../shared/hooks'
import { useTranslation } from '../shared/i18n'
import { ErrorState } from '../shared/ui'
import { PreferenceColumnWidthsProvider } from './PreferenceColumnWidthsProvider'
import { PreferenceDateFormatProvider } from './PreferenceDateFormatProvider'

export function SessionBoundary({ children }: { children: ReactNode }) {
  const session = useSession()
  const client = useQueryClient()
  const { t, i18n } = useTranslation('common')
  const { setTheme } = useTheme()
  const expired =
    session.error instanceof ApiError && session.error.problem.status === 401
  const signedOut =
    expired ||
    (session.isSuccess && (!session.data.authenticated || !session.data.user))
  useEffect(() => {
    const channel = openSessionChannel()
    if (!channel) {
      const recheck = () =>
        void client.refetchQueries({ queryKey: ['session'] })
      window.addEventListener('focus', recheck)
      return () => window.removeEventListener('focus', recheck)
    }
    channel.onmessage = ({ data }) => {
      if (data === 'signed-out') clearSession(client)
    }
    return () => channel.close()
  }, [client])
  useEffect(() => {
    if (!signedOut) return
    setTheme('system')
    document.documentElement.removeAttribute('data-density')
    void i18n.changeLanguage('ja')
  }, [i18n, signedOut, setTheme])

  if (signedOut)
    return (
      <Navigate to={expired ? '/sign-in?reason=expired' : '/sign-in'} replace />
    )
  if (session.isPending)
    return (
      <main>
        <p role="status">{t('loading')}</p>
      </main>
    )
  if (session.isError && !session.data)
    return (
      <main>
        <ErrorState onRetry={() => void session.refetch()} />
      </main>
    )
  return (
    <PreferenceDateFormatProvider key={session.data?.user?.id}>
      <PreferenceColumnWidthsProvider>
        {children}
      </PreferenceColumnWidthsProvider>
    </PreferenceDateFormatProvider>
  )
}
