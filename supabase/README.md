# Database + Setup (Supabase)

Pulse ka poora backend: tables, security (RLS), business rules (RPC), views, scheduled jobs aur demo data.
Saare rules ek asli Postgres mein test kiye gaye hain: `node tests/rules.test.mjs .` → 39 passed.

## Files
| File | Kya hai |
|---|---|
| `migrations/0001_schema.sql` | Saari tables (users, teams, daily_reports, tasks, task_logs, revenue, dependencies, leaves, notifications, audit_log, settings…) |
| `migrations/0002_rls.sql` | Row Level Security: member = apna data, lead = team, admin = sab, finance = revenue (BR-15) |
| `migrations/0003_functions.sql` | RPC: submit_plan, submit_eod, confirm_impact, unlock_report, mark_leave, confirm_revenue, move_stage, raise/ack/resolve_dependency + jobs (mark_status, escalate, reminders, digest) + last-admin guard + lockout |
| `migrations/0004_views.sql` | v_task_points (BR-07), v_pipeline_weighted, v_blockers, v_revenue_credit, v_report_compliance |
| `migrations/0005_cron.sql` | pg_cron schedule (UTC me, IST comments ke saath) |
| `seed.sql` | Demo teams, users, tasks, reports, revenue, blockers (sirf staging ke liye) |
| `functions/signup` | Join code ke saath account banana |
| `functions/login` | User ID + password login, 5 galat try = 15 min lock |
| `functions/admin-users` | Approve, edit, reset password, unlock, disable |
| `tests/rules.test.mjs` | 39 tests (RLS + business rules) |

## Setup (15 min)
1. supabase.com pe naya project banao (region: Mumbai)
2. **Authentication → Providers → Email**: "Confirm email" OFF, aur **Auth → Settings** me "Allow new users to sign up" OFF (accounts sirf signup function se bante hain)
3. **Database → Extensions**: `pg_cron` enable karo
4. **SQL Editor** me order se chalao: `0001` → `0002` → `0003` → `0004` → `0005` → `seed.sql`
5. Edge functions deploy (Supabase CLI):
   ```
   supabase functions deploy signup --no-verify-jwt
   supabase functions deploy login --no-verify-jwt
   supabase functions deploy admin-users
   supabase secrets set LOGIN_ID_SUFFIX=users.pulse.internal
   ```
6. Project Settings → API se `Project URL` aur `anon key` frontend ki `.env` me daalo

## Demo logins (seed ke baad)
admin / admin123 · aman.verma / pulse123 (Tech lead) · riya.sharma / pulse123 · karan.mehta / pulse123 (Sales lead) · neha.joshi / pulse123

## Rules yaad rakho
- Service role key **kabhi** frontend me nahi (sirf Edge Function secrets me)
- Launch se pehle `seed.sql` ka demo data hata do aur join code badlo
