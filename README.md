# Parivestra Pulse

Parivestra Ventures ka internal reporting tool: daily plan, end-of-day report, task impact, revenue, blockers aur dashboards.
React 18 + Vite + TypeScript + Tailwind CSS · Backend: Supabase (Postgres, Auth, Edge Functions).

## Chalana (local)
```
npm install
npm run dev          # http://localhost:5173
npm run build        # production build → dist/
```
Node.js 18+ chahiye.

## Demo logins
| Role | User ID | Password |
|---|---|---|
| Admin | admin | admin123 |
| Team lead (Tech) | aman.verma | pulse123 |
| Member | riya.sharma | pulse123 |
Sign-up join code: **PULSE2026**

## Deploy (Vercel, free)
1. vercel.com pe **Continue with GitHub** se login
2. **Add New → Project** → `parivestra-pulse` ke aage **Import**
3. Framework **Vite** khud detect hoga (Build: `npm run build`, Output: `dist`). Kuch mat badlo
4. **Deploy**. Har naye push pe Vercel khud dobara deploy karega
`vercel.json` SPA routing sambhal leta hai (Netlify ke liye `public/_redirects` bhi hai).

## Team ke liye: kaam kaise karein
```
git clone https://github.com/hemant-nawade/parivestra-pulse.git
cd parivestra-pulse
npm install
npm run dev
```
- Apne module ki branch banao: `git checkout -b revenue` (apna module naam)
- Sirf apne folder mein kaam karo (neeche table dekho)
- Push: `git push -u origin revenue`, phir GitHub pe Pull Request kholo
- `main` mein merge hote hi Vercel naya version live kar dega

## Modules
| Module | Folder | Owner |
|---|---|---|
| Login + Admin | `src/pages/Auth`, `src/pages/Admin` | Arya |
| Daily plan + EOD + Leave | `src/pages/Daily` | Shravani |
| Tasks + Impact + Blockers | `src/pages/Tasks` | Ramsha |
| Revenue | `src/pages/Revenue` | Sneha |
| Dashboards + Notifications | `src/pages/Dashboard` | Anuradha |
| Database + Setup | `supabase/` | Hemant |
| Theme, layout, integration, deploy | `src/index.css`, `src/layouts`, `src/App.tsx` | Hemant |

## Do modes
- **Live mode:** Vercel me `VITE_SUPABASE_URL` aur `VITE_SUPABASE_ANON_KEY` set ho toh app Supabase se chalti hai: asli login/signup, sabka data ek database me, har action server pe save aur rules server pe check.
- **Demo mode:** env variables na hon toh data browser me (localStorage). Presentation backup ke liye.
Backend setup (sirf phone se bhi): [`supabase/README.md`](supabase/README.md)

## Theme
Brand colours `src/index.css` ke `@theme` block me hain. Ek jagah badlo, poori app badlegi.
