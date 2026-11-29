import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
const dir = process.argv[2];
const db = new PGlite({ extensions: { pgcrypto } });
const run = async (sql, label) => { try { await db.exec(sql); console.log("✓", label); } catch (e) { console.log("✗", label, "→", e.message); process.exit(1); } };

await run(`
  create schema auth;
  create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create table auth.identities (id uuid, user_id uuid, provider_id text, identity_data jsonb, provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role anon; create role authenticated; create schema extensions;
`, "auth stub");
for (const f of ["0001_schema", "0002_rls", "0003_functions", "0004_views", "0006_client_auth"]) await run(fs.readFileSync(`${dir}/migrations/${f}.sql`, "utf8"), f);
await run(fs.readFileSync(`${dir}/seed.sql`, "utf8"), "seed");
await db.exec(`grant usage on schema public to anon; grant execute on all functions in schema public to anon; grant select on all tables in schema public to anon;
  grant usage on schema public, auth to authenticated; grant all on all tables in schema public to authenticated;
  grant all on all sequences in schema public to authenticated; grant execute on all functions in schema public to authenticated;
  revoke execute on function mark_status(), escalate() from authenticated;`);

const U = { admin: "00000000-0000-0000-0000-0000000000a1", aman: "00000000-0000-0000-0000-0000000000a2", riya: "00000000-0000-0000-0000-0000000000a3",
  karan: "00000000-0000-0000-0000-0000000000a4", neha: "00000000-0000-0000-0000-0000000000a5", pooja: "00000000-0000-0000-0000-0000000000a6" };
let pass = 0, fail = 0;
async function as(who, sql) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${U[who] ?? ""}', false); set role authenticated;`);
  const parts = sql.split(/;\s(?=select )/);
  for (const p of parts.slice(0, -1)) await db.exec(p);
  return (await db.query(parts[parts.length - 1])).rows;
}
async function expectOk(name, who, sql, check) {
  try { const r = await as(who, sql); if (check && !check(r)) throw new Error("check failed: " + JSON.stringify(r)); console.log("  ✓", name); pass++; }
  catch (e) { console.log("  ✗", name, "→", e.message); fail++; }
}
async function expectErr(name, who, sql, code) {
  try { await as(who, sql); console.log("  ✗", name, "→ expected", code); fail++; }
  catch (e) { if (e.message.includes(code)) { console.log("  ✓", name, `(${code})`); pass++; } else { console.log("  ✗", name, "→", e.message); fail++; } }
}

console.log("\nRLS (BR-15)");
await expectOk("riya sees only own reports", "riya", "select distinct user_id from daily_reports", (r) => r.length === 1 && r[0].user_id === U.riya);
await expectOk("aman (Tech lead) sees Tech team only", "aman", "select distinct user_id from daily_reports", (r) => r.length === 2);
await expectOk("admin sees everyone", "admin", "select distinct user_id from daily_reports", (r) => r.length === 4);
await expectOk("neha cannot read riya's tasks", "neha", `select * from tasks where owner_id = '${U.riya}'`, (r) => r.length === 0);
await expectOk("pending user sees nothing", "pooja", "select * from tasks", (r) => r.length === 0);
await expectOk("member cannot read settings (join code)", "riya", "select * from settings", (r) => r.length === 0);
await expectOk("riya sees revenue she is credited on only", "riya", "select id from revenue_entries", (r) => r.length === 1);
await expectOk("finance-like admin sees all revenue", "admin", "select id from revenue_entries", (r) => r.length === 4);
await expectOk("audit log hidden from members", "riya", "select * from audit_log", (r) => r.length === 0);

console.log("\nDaily plan + EOD (BR-02..07)");
await expectErr("plan with 2 tasks rejected", "riya", `select submit_plan('{"tasks":[{"title":"a"},{"title":"b"}],"top_task_index":0}')`, "E_PLAN_SIZE");
await expectOk("plan with 3 tasks", "riya", `select submit_plan('{"mode":"office","tasks":[{"id":"30000000-0000-0000-0000-000000000003"},{"title":"Write blog"},{"title":"Fix bug","impact_suggested":4}],"top_task_index":1}') as id`, (r) => !!r[0].id);
await expectErr("EOD missing a log", "riya", `select submit_eod('{"logs":[],"mood":4}')`, "E_MISSING_LOG");
const ids = (await as("riya", `select t.id, t.title from tasks t join task_logs l on l.task_id = t.id join daily_reports r on r.id = l.report_id where r.report_date = today_ist() order by t.title`)).map((x) => x.id);
const logs = (st3) => JSON.stringify({ logs: [
  { task_id: ids[0], status: "in_progress", pct_done: 50, hours: 2 },
  { task_id: ids[1], status: st3, pct_done: 100, hours: 3, impact_suggested: 4 },
  { task_id: ids[2], status: "done", pct_done: 100, hours: 1, impact_suggested: 2 } ], mood: 4, win: "Shipped" });
await expectErr("done + impact 4 without proof", "riya", `select submit_eod('${logs("done")}')`, "E_PROOF_REQUIRED");
await expectErr("hours above 16", "riya", `select submit_eod('${JSON.stringify({ logs: [
  { task_id: ids[0], status: "in_progress", pct_done: 50, hours: 10 }, { task_id: ids[1], status: "in_progress", pct_done: 50, hours: 5 },
  { task_id: ids[2], status: "in_progress", pct_done: 50, hours: 3 }], mood: 3 })}')`, "E_HOURS");
await expectOk("valid EOD → on_time + points", "riya", `select submit_eod('${logs("in_progress").replace('"pct_done":100,"hours":3', '"pct_done":60,"hours":3')}') as r`,
  (r) => r[0].r.status === "on_time" && r[0].r.points_today > 0);

console.log("\nImpact review (BR-08)");
await expectErr("member cannot confirm", "neha", `select confirm_impact('30000000-0000-0000-0000-000000000003', 3)`, "E_FORBIDDEN");
await expectErr("lead of other team cannot confirm", "karan", `select confirm_impact('30000000-0000-0000-0000-000000000003', 3)`, "E_FORBIDDEN");
await expectErr("changed score needs note", "aman", `select confirm_impact('30000000-0000-0000-0000-000000000003', 5)`, "E_NOTE_REQUIRED");
await expectOk("lead confirms with note", "aman", `select confirm_impact('30000000-0000-0000-0000-000000000003', 5, 'Bigger than it looks')`);

console.log("\nRevenue (BR-10..12)");
await expectErr("creator cannot confirm own entry", "karan", `select confirm_revenue('40000000-0000-0000-0000-000000000002')`, "E_OWN_ENTRY");
await expectErr("confirm needs proof", "aman", `select confirm_revenue('40000000-0000-0000-0000-000000000003')`, "E_PROOF_REQUIRED");
await expectErr("credit must total 100", "neha", `select set_revenue_credit('40000000-0000-0000-0000-000000000003', '[{"user_id":"${U.neha}","share_pct":60}]')`, "E_CREDIT_SUM");
await expectErr("lost needs reason", "neha", `select move_stage('40000000-0000-0000-0000-000000000003', 'lost')`, "E_LOST_REASON");
await expectOk("won → earned (unconfirmed)", "neha", `select move_stage('40000000-0000-0000-0000-000000000003', 'won'); select type, confidence from revenue_entries where id = '40000000-0000-0000-0000-000000000003'`,
  (r) => r[0].type === "earned" && r[0].confidence === "likely");

console.log("\nLeave (BR-19)");
await expectErr("member cannot mark past date", "riya", `select mark_leave(array[today_ist() - 5], 'full')`, "E_PAST");
await expectErr("no leave on holiday", "riya", `select mark_leave(array['2026-12-25'::date], 'full')`, "E_HOLIDAY");
await expectOk("future full-day leave → report status leave", "riya", `select mark_leave(array[today_ist() + 2], 'full', 'Family function'); select status from daily_reports where user_id = auth.uid() and report_date = today_ist() + 2`,
  (r) => r[0].status === "leave");
await expectOk("cancel future leave", "riya", `select cancel_leave(today_ist() + 2); select status from daily_reports where user_id = auth.uid() and report_date = today_ist() + 2`, (r) => r[0].status === "pending");

console.log("\nDependencies (BR-06, BR-13, BR-14)");
await expectErr("needed-by beyond 14 days", "riya", `select raise_dependency('{"title":"x","priority":"P2","owner_id":"${U.aman}","needed_by":"2030-01-01"}')`, "E_NEEDED_BY");
await expectErr("only owner can acknowledge", "neha", `select ack_dependency('50000000-0000-0000-0000-000000000001')`, "E_FORBIDDEN");
await expectErr("resolve needs note", "aman", `select resolve_dependency('50000000-0000-0000-0000-000000000001', '')`, "E_NOTE_REQUIRED");
await expectOk("resolve unblocks linked task", "aman", `select resolve_dependency('50000000-0000-0000-0000-000000000001', 'Keys shared'); select status from tasks where id = '30000000-0000-0000-0000-000000000003'`,
  (r) => r[0].status === "in_progress");

console.log("\nJobs + guards");
await expectErr("browser cannot run escalate()", "riya", `select escalate()`, "permission denied");
await db.exec("reset role");
await db.exec(`insert into dependencies (title, priority, raised_by, owner_id, needed_by, raised_at) values ('Old P1', 'P1', '${U.riya}', '${U.aman}', today_ist() - 3, now() - interval '5 days')`);
const n = (await db.query("select escalate() as n")).rows[0].n;
const lv = (await db.query("select escalation_level from dependencies where title = 'Old P1'")).rows[0].escalation_level;
console.log(lv === 3 && n >= 3 ? "  ✓ escalation reached level 3" : `  ✗ escalation level ${lv}`); lv === 3 ? pass++ : fail++;
const nn = (await db.query("select count(*)::int c from notifications where template like 'dependency_escalated%'")).rows[0].c;
console.log(nn >= 3 ? `  ✓ ${nn} escalation notifications` : "  ✗ notifications"); nn >= 3 ? pass++ : fail++;
await db.exec("select mark_status()");
const st = (await db.query("select count(*)::int c from daily_reports where locked")).rows[0].c;
console.log("  ✓ mark_status ran,", st, "old reports locked"); pass++;
try { await db.exec(`select set_config('request.jwt.claim.sub', '${U.admin}', false); update users set role = 'member' where id = '${U.admin}'`); console.log("  ✗ last admin demoted"); fail++; }
catch (e) { console.log(e.message.includes("E_LAST_ADMIN") ? "  ✓ last admin protected (E_LAST_ADMIN)" : "  ✗ " + e.message); e.message.includes("E_LAST_ADMIN") ? pass++ : fail++; }
await db.exec(`update users set role = 'finance' where id = '${U.neha}'`);
const au = (await db.query("select count(*)::int c from audit_log where action = 'update_user'")).rows[0].c;
console.log(au > 0 ? "  ✓ role change audited" : "  ✗ audit"); au > 0 ? pass++ : fail++;
const la = []; for (let i = 0; i < 5; i++) la.push((await db.query("select login_attempt('riya.sharma', false) r")).rows[0].r);
console.log(la[4].locked_until ? "  ✓ 5 wrong logins → locked 15 min" : "  ✗ lockout"); la[4].locked_until ? pass++ : fail++;

console.log("\nClient auth (0006)");
await db.exec("reset role");
const su = (meta, email) => db.exec(`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), '${email}', '${JSON.stringify(meta)}')`);
try { await su({ name: "X", login_id: "new.user", join_code: "WRONG" }, "new.user@users.pulse.internal"); console.log("  ✗ wrong join code accepted"); fail++; }
catch (e) { const ok = e.message.includes("E_JOIN_CODE"); console.log(ok ? "  ✓ wrong join code rejected" : "  ✗ " + e.message); ok ? pass++ : fail++; }
try { await su({ name: "Riya 2", login_id: "riya.sharma", join_code: "PULSE2026" }, "riya.sharma@users.pulse.internal"); console.log("  ✗ duplicate id"); fail++; }
catch (e) { const ok = e.message.includes("E_ID_TAKEN"); console.log(ok ? "  ✓ taken user ID rejected" : "  ✗ " + e.message); ok ? pass++ : fail++; }
await su({ name: "Shravani", login_id: "shravani.p", team_id: "10000000-0000-0000-0000-000000000001", join_code: "PULSE2026" }, "shravani.p@users.pulse.internal");
const nu = (await db.query("select status, role from users where login_id = 'shravani.p'")).rows[0];
console.log(nu?.status === "active" && nu.role === "member" ? "  ✓ signup creates active member" : "  ✗ signup " + JSON.stringify(nu)); nu?.status === "active" ? pass++ : fail++;
await expectOk("anon can read signup options", "", "select signup_options() o", (r) => r[0].o.teams.length === 6);
await expectErr("member cannot reset passwords", "riya", `select admin_reset_password('${U.neha}', 'temp1234')`, "E_FORBIDDEN");
await expectOk("admin resets password", "admin", `select admin_reset_password('${U.riya}', 'temp1234'); select must_change_password m from users where id = '${U.riya}'`, (r) => r[0].m === true);
await expectOk("admin edits user + auth email", "admin", `select admin_update_user('${U.riya}', 'Riya S', 'riya.s', '10000000-0000-0000-0000-000000000001', 'member'); select login_id from users where id = '${U.riya}'`, (r) => r[0].login_id === "riya.s");
await expectErr("cannot disable last admin", "admin", `select admin_set_status('${U.admin}', 'disabled')`, "E_LAST_ADMIN");
await expectOk("admin saves settings", "admin", `select admin_save_settings('NEWCODE', true, '10:00', '19:00', 500000); select join_code from settings`, (r) => r[0].join_code === "NEWCODE");
for (let i = 0; i < 5; i++) await as("", "select login_failed('karan.mehta')");
await expectOk("5 failed logins lock account", "", "select login_status('karan.mehta') s", (r) => !!r[0].s.locked_until);
await expectOk("admin unlocks", "admin", `select admin_unlock('${U.karan}'); select locked_until from users where id = '${U.karan}'`, (r) => r[0].locked_until === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
