// ⚠️ SHARED dummy data — sab padh sakte hain. Naya data chahiye toh apne
// folder mein alag file banao (jaise pages/Revenue/data.ts). Is file ko edit mat karo.
// Baad mein ye sab Supabase se aayega (Member 1).

export type Role = "member" | "lead" | "admin" | "finance";
export type TaskStatus = "planned" | "in_progress" | "done" | "blocked" | "dropped";

export const teams = ["Tech", "Sales", "Content", "SmartScout", "Design", "Ops"];

export const users = [
  { id: "u1", name: "Riya Sharma", loginId: "riya.sharma", team: "Tech", role: "member" as Role, status: "active" },
  { id: "u2", name: "Aman Verma", loginId: "aman.verma", team: "Tech", role: "lead" as Role, status: "active" },
  { id: "u3", name: "Neha Joshi", loginId: "neha.joshi", team: "Sales", role: "member" as Role, status: "active" },
  { id: "u4", name: "Karan Mehta", loginId: "karan.mehta", team: "Sales", role: "lead" as Role, status: "active" },
  { id: "u5", name: "Pooja Nair", loginId: "pooja.nair", team: "Content", role: "member" as Role, status: "pending" },
  { id: "u6", name: "Admin", loginId: "admin", team: "Ops", role: "admin" as Role, status: "active" },
];

/** Logged-in user (login ke baad session se). Session na ho toh Riya demo user. */
function sessionUserId(): string | null {
  try {
    const raw = localStorage.getItem("pulse-auth-v1");
    return raw ? (JSON.parse(raw).sessionUserId as string | null) : null;
  } catch { return null; }
}
export const currentUser = users.find((u) => u.id === sessionUserId()) ?? users[0];

export const projects = ["Pulse", "AI Factory", "School MoU", "Course Videos"];

export const tasks = [
  { id: "t1", title: "Build landing page", project: "Pulse", ownerId: "u1", status: "done" as TaskStatus, pct: 100, hours: 3, impactSuggested: 4, impactConfirmed: 4, proofUrl: "https://example.com/pr/12" },
  { id: "t2", title: "Client call with Lazada", project: "AI Factory", ownerId: "u3", status: "in_progress" as TaskStatus, pct: 50, hours: 1, impactSuggested: 5, impactConfirmed: null, proofUrl: "" },
  { id: "t3", title: "Edit course video 3", project: "Course Videos", ownerId: "u1", status: "blocked" as TaskStatus, pct: 30, hours: 2, impactSuggested: 3, impactConfirmed: null, proofUrl: "" },
  { id: "t4", title: "MoU draft for school", project: "School MoU", ownerId: "u4", status: "planned" as TaskStatus, pct: 0, hours: 0, impactSuggested: 4, impactConfirmed: null, proofUrl: "" },
  { id: "t5", title: "API keys setup", project: "AI Factory", ownerId: "u2", status: "done" as TaskStatus, pct: 100, hours: 1.5, impactSuggested: 2, impactConfirmed: 3, proofUrl: "https://example.com/doc" },
];

export const revenueEntries = [
  { id: "r1", type: "earned", client: "Pantech", amount: 50000, stage: "won", confidence: "confirmed", createdBy: "u3", linkedTasks: ["t2"], split: [{ userId: "u3", pct: 70 }, { userId: "u4", pct: 30 }] },
  { id: "r2", type: "pipeline", client: "Woosh (Coupons)", amount: 120000, stage: "proposal", confidence: "likely", createdBy: "u4", linkedTasks: [], split: [{ userId: "u4", pct: 100 }] },
  { id: "r3", type: "pipeline", client: "McWin · Meesho", amount: 80000, stage: "lead", confidence: "possible", createdBy: "u3", linkedTasks: [], split: [{ userId: "u3", pct: 100 }] },
  { id: "r4", type: "at_risk", client: "Hyzzo", amount: 40000, stage: "negotiation", confidence: "likely", createdBy: "u1", linkedTasks: ["t3"], split: [{ userId: "u1", pct: 100 }] },
];

export const stageWeights: Record<string, number> = { lead: 10, qualified: 25, proposal: 50, negotiation: 75, won: 100, lost: 0 };

export const dependencies = [
  { id: "d1", title: "API keys for app", raisedBy: "u1", ownerId: "u2", priority: "P1", neededBy: "2026-11-27", status: "open", linkedTasks: ["t3"] },
  { id: "d2", title: "School MoU sign-off", raisedBy: "u4", ownerId: "u6", priority: "P2", neededBy: "2026-11-30", status: "acknowledged", linkedTasks: ["t4"] },
  { id: "d3", title: "Course videos upload", raisedBy: "u1", ownerId: "u5", priority: "P3", neededBy: "2026-12-04", status: "in_progress", linkedTasks: [] },
  { id: "d4", title: "Landing page copy", raisedBy: "u1", ownerId: "u3", priority: "P2", neededBy: "2026-11-25", status: "resolved", linkedTasks: ["t1"] },
];

export const dailyReports = [
  { userId: "u1", date: "2026-11-28", status: "on_time", mood: 4, hours: 6.5 },
  { userId: "u2", date: "2026-11-28", status: "late", mood: 3, hours: 7 },
  { userId: "u3", date: "2026-11-28", status: "on_time", mood: 5, hours: 8 },
  { userId: "u4", date: "2026-11-28", status: "missed", mood: null, hours: 0 },
  { userId: "u5", date: "2026-11-28", status: "leave", mood: null, hours: 0 },
];

export const notifications = [
  { id: "n1", text: "Add today's plan in Pulse", link: "/today", read: false },
  { id: "n2", text: "Dependency 'API keys for app' is overdue (P1)", link: "/dependencies", read: false },
  { id: "n3", text: "Aman confirmed impact 4 on 'Build landing page'", link: "/tasks", read: false },
];

export const findUser = (id: string) => users.find((u) => u.id === id);
