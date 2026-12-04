import { RouterProvider } from 'react-router-dom'
import { ApiProvider, useTerminologySync } from './shared/api'
import { applyTerminology } from './shared/i18n'
import { router } from './app/router'
import { PreferenceDateFormatProvider } from './app/PreferenceDateFormatProvider'
import { PreferenceColumnWidthsProvider } from './app/PreferenceColumnWidthsProvider'

// Lives above the router so route error pages, which replace AppLayout, also
// use the saved company term.
function TerminologySync() {
  useTerminologySync(applyTerminology)
  return null
}

export default function App() {
  return (
    <ApiProvider>
      <TerminologySync />
      <PreferenceDateFormatProvider>
        <PreferenceColumnWidthsProvider>
          <RouterProvider router={router} />
        </PreferenceColumnWidthsProvider>
      </PreferenceDateFormatProvider>
    </ApiProvider>
  )
}
