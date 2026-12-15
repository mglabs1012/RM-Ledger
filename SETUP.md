# RM Ledger — setup guide

Follow these steps once. Everything uses free plans except the optional AI auto-fill. You create every account and type every password yourself.

## 1. Create the accounts
| Service | What it's for | Link |
|---|---|---|
| GitHub | Stores the code; nightly backups; desktop installer builds | github.com |
| Supabase | Database, logins, live sync, deed PDFs | supabase.com |
| Vercel | Hosts the web app | vercel.com (sign in with GitHub) |
| Anthropic Console *(optional)* | AI auto-fill API key | console.anthropic.com |

## 2. Supabase project
1. Supabase → **New project**. Pick region **Mumbai (ap-south-1)** and save the database password somewhere safe.
2. **Authentication → Sign In / Providers → Email**:
   - Turn **Allow new users to sign up** OFF.
   - Turn **Confirm email** OFF.
3. Link the project and push the database from this folder:
   ```powershell
   npx supabase login
   ```
   ```powershell
   npx supabase link --project-ref YOUR-PROJECT-REF
   ```
   ```powershell
   npx supabase db push
   ```
4. Load the starter dropdowns and banks: **Supabase → SQL Editor**, paste [supabase/seed.sql](supabase/seed.sql) and click **Run**.
5. Deploy the server functions:
   ```powershell
   npx supabase functions deploy admin-users
   ```
   ```powershell
   npx supabase functions deploy extract
   ```
6. *(Optional, for AI auto-fill)* Set the Anthropic key as a server secret. It never reaches the browser.
   ```powershell
   npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   ```
   Document reading uses `claude-haiku-5-5` with `high` effort by default, roughly 1 to 1.5 US cents for a 20-page case.
   **Admin → Settings → Document reading** shows the real accuracy and cost, measured on your own saved records.
   If the accuracy stays too low, try more effort first, and a bigger model only after that (about 20 times the cost):
   ```powershell
   npx supabase secrets set AUTOFILL_EFFORT=xhigh
   ```
   ```powershell
   npx supabase secrets set AUTOFILL_MODEL=claude-sonnet-5-5
   ```

## 3. Your admin login
1. **Supabase → Authentication → Users → Add user → Create new user**:
   - Email: `yourname@rmledger.local` (the part before `@` is your username)
   - Your password
   - Tick **Auto confirm user**
2. **SQL Editor** → run this, replacing `yourname`:
   ```sql
   update public.profiles set role = 'admin', full_name = 'Your Name' where username = 'yourname';
   ```
3. Create all other logins from inside the app: **Admin → Users → New login**.

## 4. Run on your PC (optional)
1. Copy `.env.example` to `.env.local`.
2. Fill in both values from **Supabase → Project Settings → API**. Use the `anon` key, never the `service_role` key.
3. Start the app:
   ```powershell
   npm run dev
   ```
   Then open http://localhost:5173.

## 5. Put it online (Vercel)
1. Push this folder to a **private** GitHub repo named `rm-ledger`.
2. Vercel → **Add New Project** → import `rm-ledger`. The framework is detected as Vite.
3. Add the environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then click **Deploy**.
4. Your app is at `https://<name>.vercel.app`. Every push to GitHub redeploys it automatically.
5. On phones, open the link and choose **Add to Home screen**.

> Vercel's free Hobby plan is meant for non-commercial use. If that's a concern for your firm, use Vercel Pro ($20/month) or Cloudflare Pages (free, commercial use allowed). Moving takes about 10 minutes and no data changes, because all data lives in Supabase.

## 6. Windows desktop app
1. In `desktop/package.json`:
   - set `appUrl` to your Vercel URL
   - set `publish.owner` to your GitHub username
2. Create an empty **public** GitHub repo named `rm-ledger-desktop`. Installers go there, so installed apps can update themselves without a password. The installer contains no secrets; it only opens your URL.
3. Create a fine-grained GitHub token with **Contents: Read and write** on `rm-ledger-desktop`. Add it to the `rm-ledger` repo as the secret `RELEASES_TOKEN`.
4. Tag a release:
   ```powershell
   git tag desktop-v1.0.0
   ```
   ```powershell
   git push origin desktop-v1.0.0
   ```
5. Download `RM-Ledger-Setup-1.0.0.exe` from the `rm-ledger-desktop` Releases page and install it on each PC.

New features reach the desktop app instantly through Vercel. You only need a new installer if `desktop/` itself changes.

## 7. Nightly automatic backup
In the `rm-ledger` GitHub repo, go to **Settings → Secrets and variables → Actions** and add:
- `SUPABASE_DB_URL`: Supabase → **Connect** → *Session pooler* URI, with your database password filled in
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

The **Nightly backup** action then runs every night at 2 AM IST and keeps each backup for 90 days. Download one from the action run's **Artifacts**.

You can also make a one-file backup any time from **Admin → Backup & restore**. It produces a ZIP with the data, an Excel copy and the deed PDFs.

## Free-tier limits to know
- Supabase free: 500 MB database (enough for many years of records) and 1 GB file storage (roughly 2,000–5,000 compressed deed PDFs).
- A free Supabase project pauses after 7 days with no activity. Daily use and the nightly backup prevent that.
