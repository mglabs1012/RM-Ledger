import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { AlertTriangle, Check, Info, Loader2, X } from 'lucide-react'
import { AuthProvider } from './lib/auth'
import { ConfirmHost, useMedia } from './components/ui'
import App from './App'
import './index.css'

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: true, retry: 1 } } })
// a "data router", so the record page can stop you from leaving with unsaved changes
const router = createBrowserRouter([{ path: '*', element: <><App /><ConfirmHost /></> }])

function Toasts() {
  // on phones the bottom of the screen holds the menu and the save bar
  const desktop = useMedia('(min-width: 768px)')
  return (
    <Toaster position={desktop ? 'bottom-right' : 'top-center'} gap={10} offset={20} mobileOffset={{ top: 12, left: 12, right: 12 }}
      duration={4500} visibleToasts={4} closeButton toastOptions={{ className: 'rm-toast' }}
      icons={{
        success: <Check size={16} strokeWidth={2.6} />, error: <X size={16} strokeWidth={2.6} />, warning: <AlertTriangle size={16} />,
        info: <Info size={16} />, loading: <Loader2 size={16} className="animate-spin" />,
      }} />
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <RouterProvider router={router} />
        <Toasts />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
