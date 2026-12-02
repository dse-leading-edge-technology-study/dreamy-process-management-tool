import { RouterProvider } from 'react-router-dom'
import { ApiProvider } from './shared/api'
import { router } from './app/router'
import { PreferenceDateFormatProvider } from './app/PreferenceDateFormatProvider'

export default function App() {
  return (
    <ApiProvider>
      <PreferenceDateFormatProvider>
        <RouterProvider router={router} />
      </PreferenceDateFormatProvider>
    </ApiProvider>
  )
}
