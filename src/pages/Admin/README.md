# Login + Admin module (Member 2)

Files:
- src/pages/Auth/Login.tsx   – login, show/hide password, 5 galat try = 15 min lock, pending/disabled message, temp password ke baad naya password
- src/pages/Auth/Signup.tsx  – user ID rules + Available/Taken check, password strength meter, join code check
- src/pages/Admin/Users.tsx  – search/filter, Approve, Edit (name/user ID/team/role), Reset password, Unlock, Disable/Enable, audit log
- src/pages/Admin/Settings.tsx – join code, approval on/off, deadlines, revenue goal, teams, projects, stage weights, holidays
- src/pages/Admin/store.ts   – dummy data + saare rules (localStorage mein save). Baad mein Supabase se replace hoga

Demo logins: admin / admin123 · riya.sharma / pulse123 · aman.verma (lead) / pulse123
Join code: PULSE2026
Last active admin ko disable/demote nahi kar sakte.
