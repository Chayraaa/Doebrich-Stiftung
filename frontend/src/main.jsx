import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import DialogProvider from './DialogProvider'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './interactions.css'
import App from './App.jsx'

const router = createBrowserRouter([
  {
    path: '/*',
    element: (
      <DialogProvider>
        <App />
      </DialogProvider>
    ),
  },
])
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
