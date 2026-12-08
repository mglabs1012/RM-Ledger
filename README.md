# RM Ledger

A multi-bank ledger for REM/RM mortgage-deed executions. It has 5 pages: **Login · Ledger · Record · Reports · Admin**.

- **Stack:** React + Vite + Tailwind on Vercel, and Supabase (Postgres, Auth, Realtime, Storage, Edge Functions).
- **Desktop:** an Electron shell for Windows (`desktop/`).
- **Setup:** see **[SETUP.md](SETUP.md)** for the step-by-step guide.

## Where things are
| Path | What |
|---|---|
| `supabase/migrations/` | Tables, row-level security, the audit trigger, deed storage, and the restore functions |
| `supabase/seed.sql` | Starter dropdowns: issues, remarks, SROs, deed types, banks |
| `supabase/functions/admin-users` | Creates logins, resets passwords, activates and deactivates users (admin only) |
| `supabase/functions/extract` | AI auto-fill from documents (Claude). Files are never stored. |
| `src/pages/` | Ledger, Execution record, Reports, Admin, Login |
| `src/lib/` | Data hooks, Excel import/export, PDF output, one-file backup/restore |
| `desktop/` | Windows app: loads the hosted URL, has an offline screen and auto-update |
| `.github/workflows/` | Nightly backup, and the desktop installer build |

## Rules the database enforces (not just the UI)
- Employees see and edit only records assigned to them or created by them. Only the admin can reassign, cancel or delete.
- Every change is written to the timeline by a database trigger, showing old → new values, who made it, and whether it was made "as" an employee. Timeline rows can't be edited or deleted.
- A record can't be marked **Completed** or **Delivered** until a final deed PDF is uploaded.
- Deed PDFs are versioned. Employees can add new versions, and only the admin can delete old ones.
- Billing data and billing timeline entries are visible to the admin only.

## Commands
```powershell
npm run dev
```
```powershell
npm run build
```
