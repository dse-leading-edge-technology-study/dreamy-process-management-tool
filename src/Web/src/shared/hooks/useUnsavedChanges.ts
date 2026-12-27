import { createContext, useContext, useId, useLayoutEffect } from 'react'

export const UnsavedChangesContext = createContext<{
  register: (id: string) => void
  release: (id: string) => void
  confirm: (action: () => void) => void
} | null>(null)

function beforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}

export function useUnsavedChanges(dirty: boolean) {
  const context = useContext(UnsavedChangesContext)
  const id = useId()
  useLayoutEffect(() => {
    if (!dirty) return
    context?.register(id)
    // Each dialog owns its listener, including when nested in another editor.
    const warn = (event: BeforeUnloadEvent) => beforeUnload(event)
    window.addEventListener('beforeunload', warn)
    return () => {
      context?.release(id)
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty, context, id])
  // For screens with their own explicit discard confirmation.
  return () => context?.release(id)
}
