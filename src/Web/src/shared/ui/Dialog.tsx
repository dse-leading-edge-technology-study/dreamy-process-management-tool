import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  ModalOverlay,
  Modal,
  Dialog as AriaDialog,
  Heading,
} from 'react-aria-components'
import { useUnsavedChanges } from '../hooks/useUnsavedChanges'
import { X } from 'lucide-react'
import { useTranslation } from '../i18n'
import { Button, IconButton } from './Button'
import styles from './ui.module.css'

interface DialogFocusBoundary {
  restoreFocus: () => void
}
const DialogFocusContext = createContext<DialogFocusBoundary | null>(null)
function useDialogFocusBoundary(open: boolean) {
  const parentBoundary = useContext(DialogFocusContext)
  useEffect(() => {
    if (!open || !parentBoundary) return
    return () => {
      // React Aria restores the opener first; only recover within a surviving parent.
      requestAnimationFrame(parentBoundary.restoreFocus)
    }
  }, [open, parentBoundary])
  const root = useRef<HTMLElement>(null)
  const lastFocused = useRef<HTMLElement>(null)
  const onFocus = useCallback((event: FocusEvent) => {
    if (
      event.target instanceof HTMLElement &&
      root.current?.contains(event.target)
    )
      lastFocused.current = event.target
  }, [])
  const dialogRef = useCallback(
    (element: HTMLElement | null) => {
      root.current?.removeEventListener('focusin', onFocus)
      root.current = element
      element?.addEventListener('focusin', onFocus)
    },
    [onFocus],
  )
  const boundary = useMemo(
    () => ({
      restoreFocus: () => restoreParentFocus(root, lastFocused),
    }),
    [],
  )
  return { boundary, dialogRef }
}
function restoreParentFocus(
  rootRef: RefObject<HTMLElement | null>,
  lastFocused: RefObject<HTMLElement | null>,
) {
  const root = rootRef.current
  if (!root?.isConnected || root.closest('[aria-hidden="true"], [inert]'))
    return
  const available = (element: HTMLElement) => {
    const style = window.getComputedStyle(element)
    return (
      element.isConnected &&
      !element.matches(':disabled, [aria-disabled="true"]') &&
      !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
      style.display !== 'none' &&
      style.visibility !== 'hidden'
    )
  }
  const active = document.activeElement
  if (
    active instanceof HTMLElement &&
    active !== root &&
    root.contains(active) &&
    available(active)
  )
    return
  const previous = lastFocused.current
  if (
    previous &&
    previous !== root &&
    root.contains(previous) &&
    available(previous)
  ) {
    previous.focus({ preventScroll: true })
    return
  }
  const selector =
    'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  const footer = root.querySelector('footer')
  const candidates = [
    ...(footer?.querySelectorAll<HTMLElement>(selector) ?? []),
    ...root.querySelectorAll<HTMLElement>(selector),
  ]
  // A disabled button's explanation loses its tab stop as soon as a pending
  // request completes. It remains reachable by Tab, but is not a safe fallback.
  const target =
    candidates.find(
      (element) =>
        !element.classList.contains(styles.disabledAction) &&
        available(element),
    ) ?? root
  target.focus({ preventScroll: true })
}

export interface DialogProps {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  dirty?: boolean
  pending?: boolean
}
function DialogFrame({
  title,
  open,
  onClose,
  children,
  footer,
  dirty,
  pending,
  drawer = false,
}: DialogProps & { drawer?: boolean }) {
  const { t } = useTranslation('common')
  const { boundary, dialogRef } = useDialogFocusBoundary(open)
  const release = useUnsavedChanges(open && !!dirty)
  const [confirming, setConfirming] = useState(false)
  const dismiss = () => {
    if (pending) return
    if (dirty) setConfirming(true)
    else onClose()
  }
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) dismiss()
      }}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      className={`${styles.overlay} ${drawer ? styles.drawerOverlay : ''}`}
    >
      <Modal className={`${styles.modal} ${drawer ? styles.drawer : ''}`}>
        <DialogFocusContext.Provider value={boundary}>
          <AriaDialog ref={dialogRef} className={styles.dialog}>
            <header className={styles.dialogHeader}>
              <Heading slot="title">{title}</Heading>
              <IconButton
                label={t('close')}
                variant="ghost"
                pending={pending}
                onClick={dismiss}
              >
                <X size={18} />
              </IconButton>
            </header>
            <div className={styles.dialogBody}>{children}</div>
            {footer && (
              <footer className={styles.dialogFooter}>{footer}</footer>
            )}
            <ConfirmDialog
              title={t('discardTitle')}
              open={confirming}
              onClose={() => setConfirming(false)}
              onConfirm={() => {
                setConfirming(false)
                release()
                onClose()
              }}
              confirmLabel={t('discard')}
              cancelLabel={t('keepEditing')}
              danger
            >
              {t('discardDescription')}
            </ConfirmDialog>
          </AriaDialog>
        </DialogFocusContext.Provider>
      </Modal>
    </ModalOverlay>
  )
}
export function Dialog(props: DialogProps) {
  return <DialogFrame key={String(props.open)} {...props} />
}
export function Drawer(props: DialogProps) {
  return <DialogFrame key={String(props.open)} {...props} drawer />
}
export interface ConfirmDialogProps extends Omit<DialogProps, 'footer'> {
  onConfirm: () => void
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}
export function ConfirmDialog({
  title,
  open,
  onClose,
  onConfirm,
  confirmLabel,
  cancelLabel,
  pending,
  danger,
  children,
}: ConfirmDialogProps) {
  const { t } = useTranslation('common')
  const { boundary, dialogRef } = useDialogFocusBoundary(open)
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      className={styles.overlay}
    >
      <Modal className={styles.modal}>
        <DialogFocusContext.Provider value={boundary}>
          <AriaDialog ref={dialogRef} className={styles.dialog}>
            <header className={styles.dialogHeader}>
              <Heading slot="title">{title}</Heading>
            </header>
            <div className={styles.dialogBody}>{children}</div>
            <footer className={styles.dialogFooter}>
              <Button
                autoFocus
                disabled={pending}
                disabledReason={t('disabledReasons.pending')}
                onClick={onClose}
              >
                {cancelLabel ?? t('cancel')}
              </Button>
              <Button
                pending={pending}
                variant={danger ? 'danger' : 'primary'}
                onClick={onConfirm}
              >
                {confirmLabel ?? t('confirm')}
              </Button>
            </footer>
          </AriaDialog>
        </DialogFocusContext.Provider>
      </Modal>
    </ModalOverlay>
  )
}
