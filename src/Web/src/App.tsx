import { RouterProvider } from 'react-router-dom'
import { ApiProvider } from './shared/api'
import { router } from './app/router'

export default function App() {
  return (
    <ApiProvider>
      <RouterProvider router={router} />
    </ApiProvider>
  )
}
