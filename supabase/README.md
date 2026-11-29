# Database + Setup (Supabase) — Owner: Hemant

Pulse ka poora backend: tables, security (RLS), business rules (RPC), views, jobs, auth helpers aur demo data.
Saare rules ek asli Postgres (PGlite) mein test kiye gaye: **50 tests pass**.

## Setup — sirf phone/browser se (15 min, koi CLI nahi)
1. **supabase.com** → New project → naam `parivestra-pulse`, region **Mumbai**
   (Free plan me 2 active projects milte hain; limit ho toh purana project **Pause** karo — paused projects gine nahi jaate)
2. **Authentication → Sign In / Providers → Email**: "Confirm email" **OFF**. "Allow new users to sign up" **ON** rehne do
3. **SQL Editor → New query**: [`setup.sql`](setup.sql) ka poora text paste karo → **Run**
   (GitHub pe file kholo → **Raw** → sab select → copy)
4. **Project Settings → API**: `Project URL` aur `anon public` key copy karo
5. **Vercel → Project → Settings → Environment Variables** me daalo, phir **Redeploy**:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon key
6. (Optional) **Database → Extensions → pg_cron** enable karke `migrations/0005_cron.sql` run karo: reminders, auto late/missed, blocker escalation

Env variables na hon toh app **demo mode** mein chalta hai (browser localStorage) — kuch tootega nahi.

## Demo logins (setup ke baad)
admin / admin123 · aman.verma / pulse123 (Tech lead) · riya.sharma / pulse123 · karan.mehta / pulse123 (Sales lead) · neha.joshi / pulse123
Join code: `PULSE2026`. Launch se pehle admin password aur join code badlo, demo data hatao.

## Files
| File | Kya hai |
|---|---|
| `setup.sql` | Neeche ki saari files ek me (SQL Editor ke liye) |
| `migrations/0001_schema.sql` | Tables |
| `migrations/0002_rls.sql` | Row Level Security: member = apna, lead = team, admin = sab, finance = revenue |
| `migrations/0003_functions.sql` | submit_plan, submit_eod, confirm_impact, unlock_report, mark_leave, confirm_revenue, move_stage, raise/ack/resolve_dependency, jobs, last-admin guard |
| `migrations/0004_views.sql` | v_task_points, v_pipeline_weighted, v_blockers, v_revenue_credit, v_report_compliance |
| `migrations/0005_cron.sql` | pg_cron schedule (optional) |
| `migrations/0006_client_auth.sql` | Signup trigger (join code), lockout, admin actions — Edge Functions ke bina |
| `seed.sql` | Demo data |
| `functions/` | Optional Edge Functions (CLI wale setup ke liye) |
| `tests/rules.test.mjs` | 50 tests: `npm i @electric-sql/pglite` phir `node tests/rules.test.mjs supabase` |

## Security notes
- Service role key **kabhi** frontend/Vercel me nahi
- Login lockout browser se chalta hai; koi seedha Auth API se try kare toh lockout bypass ho sakta hai (internal tool ke liye theek; strict chahiye toh `functions/login` deploy karo)
