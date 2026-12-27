import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useBlocker } from 'react-router-dom'
import { UnsavedChangesContext } from '../shared/hooks/useUnsavedChanges'
import { useTranslation } from '../shared/i18n'
import { ConfirmDialog } from '../shared/ui'

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation('common')
  // One router blocker covers all open editors, including nested dialogs.
  const unsaved = useRef(new Set<string>())
  const [pending, setPending] = useState<{ action: () => void }>()
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      unsaved.current.size > 0 &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  )
  const context = useMemo(
    () => ({
      register: (id: string) => {
        unsaved.current.add(id)
      },
      release: (id: string) => {
        unsaved.current.delete(id)
      },
      confirm: (action: () => void) => {
        if (unsaved.current.size) setPending({ action })
        else action()
      },
    }),
    [],
  )
  const cancel = () => {
    if (blocker.state === 'blocked') blocker.reset()
    setPending(undefined)
  }
  return (
    <UnsavedChangesContext.Provider value={context}>
      {children}
      <ConfirmDialog
        open={blocker.state === 'blocked' || !!pending}
        title={t('discardTitle')}
        confirmLabel={t('discard')}
        cancelLabel={t('keepEditing')}
        danger
        onClose={cancel}
        onConfirm={() => {
          if (blocker.state === 'blocked') blocker.proceed()
          else pending?.action()
          setPending(undefined)
        }}
      >
        {t('discardDescription')}
      </ConfirmDialog>
    </UnsavedChangesContext.Provider>
  )
}
