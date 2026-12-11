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
          <Toaster position="bottom-right" richColors closeButton gap={10} offset={20}
            toastOptions={{
              classNames: {
                toast: '!rounded-2xl !border !border-white/70 !bg-white/90 !shadow-pop !backdrop-blur-xl !font-sans',
                title: '!font-semibold !text-ink-900',
                description: '!text-ink-500',
                actionButton: '!rounded-lg !bg-brand-gradient !font-semibold',
              },
            }} />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
