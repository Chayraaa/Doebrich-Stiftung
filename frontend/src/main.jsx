import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './interactions.css'
import Website from './website/Website'

const router = createBrowserRouter([
  { path: '/preview', element: <Website preview /> },
  ...['/', '/de/*', '/pages/*'].map((path) => ({ path, element: <Website /> })),
  {
    path: '/*',
    hydrateFallbackElement: <div aria-busy="true" />,
    lazy: async () => ({ Component: (await import('./Admin')).default }),
  },
])
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
