// Routes + login guard + role guard. Pages lazy-load hote hain (fast first load).
import { lazy, Suspense, type ReactNode } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import AppShell from "./layouts/AppShell";
import Login from "./pages/Auth/Login";
import Signup from "./pages/Auth/Signup";
import { useStore, homeFor } from "./pages/Admin/store";
import type { Role } from "./data/dummy";

const Today = lazy(() => import("./pages/Daily/Today"));
const Report = lazy(() => import("./pages/Daily/Report"));
const Tasks = lazy(() => import("./pages/Tasks/Tasks"));
const Review = lazy(() => import("./pages/Tasks/Review"));
const Dependencies = lazy(() => import("./pages/Tasks/Dependencies"));
const Revenue = lazy(() => import("./pages/Revenue/Revenue"));
const MyDashboard = lazy(() => import("./pages/Dashboard/MyDashboard"));
const TeamDashboard = lazy(() => import("./pages/Dashboard/TeamDashboard"));
const AdminOverview = lazy(() => import("./pages/Dashboard/AdminOverview"));
const Notifications = lazy(() => import("./pages/Dashboard/Notifications"));
const AdminUsers = lazy(() => import("./pages/Admin/Users"));
const AdminSettings = lazy(() => import("./pages/Admin/Settings"));

function useMe() {
  const { users, sessionUserId } = useStore();
  return users.find((u) => u.id === sessionUserId && u.status === "active") ?? null;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe();
  const loc = useLocation();
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const me = useMe();
  if (!me) return <Navigate to="/login" replace />;
  if (!roles.includes(me.role)) return <Navigate to={homeFor(me.role)} replace />;
  return <>{children}</>;
}

function Home() {
  const me = useMe();
  return <Navigate to={me ? homeFor(me.role) : "/login"} replace />;
}

function PageLoader() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-slate-200" />
      <div className="grid sm:grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-slate-200/70" />)}</div>
      <div className="h-72 rounded-2xl bg-slate-200/60" />
    </div>
  );
}

const lead: Role[] = ["lead", "admin"];
const admin: Role[] = ["admin"];
const workers: Role[] = ["member", "lead", "admin"];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />

      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/" element={<Home />} />
        <Route path="*" element={<Suspense fallback={<PageLoader />}><Routes>
          <Route path="/today" element={<RequireRole roles={workers}><Today /></RequireRole>} />
          <Route path="/report" element={<RequireRole roles={workers}><Report /></RequireRole>} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/dependencies" element={<Dependencies />} />
          <Route path="/revenue" element={<Revenue />} />
          <Route path="/analytics/me" element={<RequireRole roles={workers}><MyDashboard /></RequireRole>} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/team" element={<RequireRole roles={lead}><TeamDashboard /></RequireRole>} />
          <Route path="/review" element={<RequireRole roles={lead}><Review /></RequireRole>} />
          <Route path="/admin" element={<RequireRole roles={admin}><AdminOverview /></RequireRole>} />
          <Route path="/admin/users" element={<RequireRole roles={admin}><AdminUsers /></RequireRole>} />
          <Route path="/admin/settings" element={<RequireRole roles={admin}><AdminSettings /></RequireRole>} />
          <Route path="*" element={<Home />} />
        </Routes></Suspense>} />
      </Route>
    </Routes>
  );
}
