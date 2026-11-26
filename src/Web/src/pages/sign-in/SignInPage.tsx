import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, useSignIn } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button, Card, ErrorState, PageHeader } from '../../shared/ui'
import { namespace } from './messages'

export default function SignInPage() {
  const { t } = useTranslation(namespace)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const signIn = useSignIn()
  const [denied, setDenied] = useState(false)
  const submit = async () => {
    setDenied(false)
    try {
      const session = await signIn.mutateAsync()
      if (session.authenticated && session.user)
        navigate('/projects', { replace: true })
      else setDenied(true)
    } catch {
      /* The mutation retains the failed authentication state. */
    }
  }
  const problem =
    signIn.error instanceof ApiError ? signIn.error.problem : undefined
  const error = denied || signIn.isError
  const message =
    denied || problem?.status === 403
      ? 'denied'
      : problem?.code.includes('expired')
        ? 'expired'
        : 'failed'
  return (
    <main>
      <PageHeader title={t('title')} />
      <Card>
        {error ? (
          <ErrorState title={t(message)} />
        ) : (
          params.get('reason') === 'expired' && (
            <ErrorState title={t('expired')} />
          )
        )}
        <Button
          variant="primary"
          size="lg"
          pending={signIn.isPending}
          onClick={() => void submit()}
        >
          {t(signIn.isPending ? 'pending' : 'signIn')}
        </Button>
      </Card>
    </main>
  )
}
