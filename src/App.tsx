import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { RotateCcw, WifiOff } from 'lucide-react'
import { useAuth } from './lib/auth'
import { isConfigured } from './lib/supabase'
import Layout from './components/Layout'
import { Button, Spinner } from './components/ui'
import Login from './pages/Login'
import Ledger from './pages/Ledger'

const loadRecord = () => import('./pages/Execution')
const loadPending = () => import('./pages/Pending')
const ExecutionPage = lazy(loadRecord)
const Pending = lazy(loadPending)
const Reports = lazy(() => import('./pages/Reports'))
const Admin = lazy(() => import('./pages/Admin'))

export default function App() {
  const { session, profile, loading, role, problem, reloadProfile, signOut } = useAuth()

  // fetch the pages opened most while the ledger is being read, so they open without a wait
  const ready = !!profile
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => { loadRecord().catch(() => {}); loadPending().catch(() => {}) }, 1500)
    return () => clearTimeout(t)
  }, [ready])

  if (!isConfigured) return <SetupNeeded />
  if (loading) return <Spinner className="h-dvh" />
  if (!session) return <Login />
  if (profile && !profile.active) return <Login blocked />
  if (!profile) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="card max-w-sm p-7 text-center">
          <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-ink-100 text-ink-500"><WifiOff size={21} /></span>
          <h1 className="text-lg font-semibold">Could not open your account</h1>
          <p className="mt-1 text-sm text-ink-500">{problem ?? 'Check the internet connection and try again.'}</p>
          <div className="mt-5 flex justify-center gap-2">
            <Button onClick={() => signOut()}>Sign out</Button>
            <Button variant="primary" onClick={() => reloadProfile()}><RotateCcw size={15} /> Try again</Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Layout>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Ledger />} />
          <Route path="/pending" element={<Pending />} />
          <Route path="/e/:id" element={<ExecutionPage />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/admin" element={role === 'admin' ? <Admin /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  )
}

function SetupNeeded() {
  return (
    <div className="card mx-auto mt-24 max-w-md p-7 text-sm">
      <img src="/icon.svg" className="mb-4 size-11 rounded-2xl" alt="" />
      <h1 className="mb-2 text-lg font-semibold">RM Ledger: setup needed</h1>
      <p className="leading-relaxed text-ink-600">
        Supabase keys are missing. Copy <code>.env.example</code> to <code>.env.local</code> and fill in
        <code> VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart. See <code>SETUP.md</code>.
      </p>
    </div>
  )
}
