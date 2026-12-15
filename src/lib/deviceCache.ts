/**
 * Small things kept on this device so the app opens at once: your profile and the shared lists (banks, branches, offices).
 * Never case records. Everything here is cleared on sign-out.
 */
const PREFIX = 'rm.c1.'

export function remember(key: string, value: unknown) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)) } catch { /* storage full or blocked: just slower */ }
}
export function recall<T>(key: string): T | undefined {
  try { const v = localStorage.getItem(PREFIX + key); return v ? (JSON.parse(v) as T) : undefined } catch { return undefined }
}
export function forget(key?: string) {
  try {
    if (key) return localStorage.removeItem(PREFIX + key)
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k))
  } catch { /* ignore */ }
}
