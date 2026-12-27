import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

function keyword(search: string) {
  return new URLSearchParams(search).get('q') ?? ''
}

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
    const onPop = () => {
      cancel()
      // The browser can push a search and go back before React renders
      // the push. In that case the router key below never changes.
      if (
        window.location.pathname === location.pathname &&
        window.location.search === location.search
      )
        apply(keyword(location.search))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [cancel, apply, location.pathname, location.search])
  useEffect(() => {
    if (handledKey.current === location.key) return
    handledKey.current = location.key
    if (type !== 'POP') return
    cancel()
    apply(keyword(location.search))
  }, [location, type, cancel, apply])
}
