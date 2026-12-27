import { useContext, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { basicRoleDefinitions } from '../shared/api/catalog'
import { useSignOut, type User } from '../shared/api'
import { UnsavedChangesContext } from '../shared/hooks/useUnsavedChanges'
import { useTranslation } from '../shared/i18n'
import { Button, Dialog, MoreMenu } from '../shared/ui'
import styles from './layout.module.css'

export function AccountMenu({
  user,
  label,
  children,
}: {
  user?: User | null
  label: string
  children: ReactNode
}) {
  const { t, i18n } = useTranslation('common')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const navigate = useNavigate()
  const signOut = useSignOut()
  const guard = useContext(UnsavedChangesContext)
  const roles = [
    ...new Set([...(user?.roles ?? []), ...(user?.basicRoles ?? [])]),
  ]
  const logout = () => {
    if (guard) guard.confirm(() => signOut.mutate())
    else signOut.mutate()
  }
  return (
    <>
      <MoreMenu
        label={label}
        triggerClassName={styles.account}
        triggerContent={
          <>
            {children}
            <ChevronDown size={14} aria-hidden="true" />
          </>
        }
      >
        {roles.length > 0 && (
          <div className={styles.roles}>
            <strong>{t('roles')}</strong>
            <div>
              {roles
                .map(
                  (role) =>
                    basicRoleDefinitions.find((item) => item.code === role)
                      ?.names[locale] ?? t(`roleNames.${role}`),
                )
                .join(' · ')}
            </div>
          </div>
        )}
        <Button
          variant="ghost"
          disabled={signOut.isPending}
          disabledReason={t('disabledReasons.pending')}
          onClick={() => navigate('/settings')}
        >
          {t('settings')}
        </Button>
        <Button variant="ghost" pending={signOut.isPending} onClick={logout}>
          {t('signOut')}
        </Button>
      </MoreMenu>
      <Dialog
        title={t('signOut')}
        open={signOut.isError}
        onClose={signOut.reset}
        footer={
          <>
            <Button onClick={signOut.reset}>{t('cancel')}</Button>
            <Button variant="primary" onClick={logout}>
              {t('retry')}
            </Button>
          </>
        }
      >
        <p role="alert">{t('signOutFailure')}</p>
      </Dialog>
    </>
  )
}
