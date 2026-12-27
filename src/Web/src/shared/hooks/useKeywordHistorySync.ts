import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

// Back/forward (POP) navigation must win over a pending keyword edit, even
// when q is identical in both history entries; push/replace must not.
export function useKeywordHistorySync(
  cancel: () => void,
  apply: (keyword: string) => void,
) {
  const location = useLocation()
  const type = useNavigationType()
  const handledKey = useRef(location.key)
  // A pending timer can run after Back/Forward but before React commits the
  // new location. Cancel at the browser event so it cannot push a stale URL.
  useEffect(() => {
    window.addEventListener('popstate', cancel)
    return () => window.removeEventListener('popstate', cancel)
  }, [cancel])
  useEffect(() => {
    if (handledKey.current === location.key) return
    handledKey.current = location.key
    if (type !== 'POP') return
    cancel()
    apply(new URLSearchParams(location.search).get('q') ?? '')
  }, [location, type, cancel, apply])
}
