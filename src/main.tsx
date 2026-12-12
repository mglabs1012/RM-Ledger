import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { AuthProvider } from './lib/auth'
import { ConfirmHost } from './components/ui'
import App from './App'
import './index.css'

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: true, retry: 1 } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <BrowserRouter>
          <App />
          <ConfirmHost />
          <Toaster position="bottom-left" gap={10} offset={20} mobileOffset={{ bottom: 92 }}
            toastOptions={{
              classNames: {
                toast: '!rounded-xl !border-0 !bg-ink-900 !text-white !shadow-lift !font-sans',
                title: '!font-normal !text-white',
                description: '!text-white/70',
                actionButton: '!rounded-full !bg-transparent !text-brand-300 !font-medium',
              },
            }} />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
