import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { isConfigured } from './lib/supabase'
import Layout from './components/Layout'
import { Spinner } from './components/ui'
import Login from './pages/Login'
import Ledger from './pages/Ledger'
const ExecutionPage = lazy(() => import('./pages/Execution'))

const Reports = lazy(() => import('./pages/Reports'))
const Admin = lazy(() => import('./pages/Admin'))

export default function App() {
  const { session, profile, loading, role } = useAuth()

  if (!isConfigured) return <SetupNeeded />
  if (loading) return <Spinner className="h-dvh" />
  if (!session) return <Login />
  if (profile && !profile.active) return <Login blocked />

  return (
    <Layout>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Ledger />} />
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
    <div className="mx-auto mt-24 max-w-md card p-7 text-sm">
      <img src="/icon.svg" className="mb-4 size-11 rounded-2xl " alt="" />
      <h1 className="mb-2 text-lg font-semibold">RM Ledger: setup needed</h1>
      <p className="leading-relaxed text-ink-600">
        Supabase keys are missing. Copy <code>.env.example</code> to <code>.env.local</code> and fill in
        <code> VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart. See <code>SETUP.md</code>.
      </p>
    </div>
  )
}
