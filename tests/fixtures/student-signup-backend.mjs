// Disposable local review fixture: REAL PostgreSQL/RLS, modeled Auth/email.
// This is NOT GoTrue/SMTP acceptance. No real account, mail or provider is used.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHmac, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
if (!process.argv.includes("--synthetic-only")) throw new Error("Explicit synthetic fixture required");
const socket = realpathSync(process.env.ARIZE_TEST_SOCKET ?? "");
assert.match(socket, /^\/private\/tmp\/arize-student-signup\.[A-Za-z0-9]+$/);
const database = "student_signup_ui", port = 3168, app = "http://127.0.0.1:3169";
// Explicit owner-authorized identifier for LOCAL review only. It does not send
// email or contact a real Auth service. No personal address is committed here.
const reviewEmail = process.env.ARIZE_STUDENT_REVIEW_EMAIL;
if (reviewEmail !== undefined) assert.match(reviewEmail, /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/);
const args = ["-h", socket, "-p", "55447", "-U", "arize_signup_test", "-d", database];
const lit = v => v == null ? "null" : `'${String(v).replaceAll("'", "''")}'`;
const run = sql => spawnSync("psql", [...args, "-XAtq", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], { input: sql, encoding: "utf8" });
const created = spawnSync("createdb", args.slice(0, -2).concat(database), { encoding: "utf8" });
assert.equal(created.status, 0, "Use a fresh fixture database; never overwrite another database");
const files = readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter(f => f >= "20261026" && f.endsWith(".sql")).sort();
const schema = `create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean not null default false);
create table auth.mfa_factors(id uuid primary key,user_id uuid,status text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal','aal1')$$;
grant usage on schema auth to anon,authenticated,service_role;
grant execute on function auth.uid(),auth.jwt() to anon,authenticated,service_role;
${files.map(f => readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), "utf8")).join("\n")}`;
const boot = run(schema);
assert.equal(boot.status, 0, "Synthetic fixture migration replay failed");
const users = new Map(), tokens = new Map(), codes = new Map();
function makeUser(email, confirmed, metadata = {}) {
  const now = new Date().toISOString(), id = randomUUID();
  const user = { id, aud: "authenticated", role: "authenticated", email, email_confirmed_at: confirmed ? now : null,
    created_at: now, updated_at: now, last_sign_in_at: now, is_anonymous: false,
    user_metadata: metadata, app_metadata: { provider: "email", providers: ["email"] }, identities: [{ id, provider: "email" }], factors: [] };
  assert.equal(run(`insert into auth.users(id,email,email_confirmed_at) values(${lit(id)},${lit(email)},${lit(user.email_confirmed_at)});`).status, 0);
  users.set(email, user); return user;
}
const reviewer = makeUser("reviewer@example.test", true), other = makeUser("other-admin@example.test", true);
const school = "d2000000-0000-4000-8000-000000000001";
assert.equal(run(`insert into public.student_operators(user_id) values(${lit(reviewer.id)}),(${lit(other.id)});
insert into public.student_signup_reviewers values(${lit(reviewer.id)});
insert into public.student_schools(id,name) values(${lit(school)},'Fictional Pilot High School');
insert into public.student_signup_school_settings(school_id,enabled,review_reference,updated_by) values(${lit(school)},true,'Synthetic review',${lit(reviewer.id)});`).status, 0);
function session(user) {
  const issued = Math.floor(Date.now() / 1000);
  const head = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: user.id, aud: "authenticated", role: "authenticated", email: user.email, iat: issued, exp: issued + 3600, aal: "aal1", amr: [{ method: "password", timestamp: issued }], session_id: randomUUID(), app_metadata: user.app_metadata, user_metadata: user.user_metadata })).toString("base64url");
  const token = `${head}.${payload}.${createHmac("sha256", "fictional-signup-not-a-real-key").update(`${head}.${payload}`).digest("base64url")}`;
  tokens.set(token, user);
  return { access_token: token, refresh_token: `fixture-refresh-${user.id}`, token_type: "bearer", expires_in: 3600, expires_at: issued + 3600, user };
}
function sqlResult(user, expression) {
  const result = run(`begin;set local role ${user ? "authenticated" : "anon"};${user ? `set local request.jwt.claim.sub=${lit(user.id)};` : ""}select to_jsonb(${expression});commit;`);
  return result.status ? { error: true, code: result.stderr.match(/ERROR:\s+([A-Z0-9]{5}):/)?.[1] ?? "42501" } : { data: JSON.parse(result.stdout.trim() || "null") };
}
const rpc = {
  student_signup_schools: () => "public.student_signup_schools()",
  student_signup_state: () => "public.student_signup_state()",
  student_signup_review_allowed: () => "public.student_signup_review_allowed()",
  student_signup_review_queue: b => `public.student_signup_review_queue(${lit(b.p_page ?? 0)}::integer)`,
  student_request_school_access: b => `public.student_request_school_access(${lit(b.p_school)}::uuid,${lit(b.p_name)},${lit(b.p_school_name)})`,
  student_review_signup: b => `public.student_review_signup(${lit(b.p_request)}::uuid,${lit(b.p_revision)}::integer,${lit(b.p_approve)}::boolean,${lit(b.p_reference)},${lit(b.p_verified)}::boolean,${lit(b.p_school)}::uuid)`,
  student_signup_school_controls: b => `public.student_signup_school_controls(${lit(b.p_school)}::uuid,${lit(b.p_enabled)}::boolean,${lit(b.p_reference)})`,
  student_operations_state: () => "public.student_operations_state()",
  student_calendar_state: () => "public.student_calendar_state()",
  student_operator_overview: () => "public.student_operator_overview()",
  student_find_enrollment: b => `public.student_find_enrollment(${lit(b.p_email)})`,
};
function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": app,
    "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info,x-supabase-api-version", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" }); res.end(JSON.stringify(body));
}
createServer(async (req, res) => {
  if (req.headers.host !== `127.0.0.1:${port}`) return json(res, 403, {});
  if (req.method === "OPTIONS") return json(res, 200, {});
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  let raw = ""; for await (const chunk of req) { raw += chunk; if (raw.length > 8192) return json(res, 413, {}); }
  let b = {}; try { if (raw) b = JSON.parse(raw); } catch { return json(res, 400, {}); }
  const user = tokens.get(req.headers.authorization?.replace(/^Bearer /, ""));
  if (url.pathname === "/fixture/inbox") return json(res, 200, { note: "MODELED email only. No message was sent.", items: [...codes].map(([code, u]) => ({ email: u.email, link: `${app}/auth/callback?code=${code}` })) });
  if (url.pathname === "/auth/v1/signup") {
    if ((!/^[a-z0-9.+-]+@example\.test$/.test(b.email ?? "") && b.email !== reviewEmail) || !String(b.password).startsWith("Student-fixture-only")) return json(res, 400, { code: "fixture_only", msg: "Only explicit local-review identities and Student-fixture-only passwords are accepted" });
    if (users.has(b.email)) return json(res, 200, { user: { ...users.get(b.email), identities: [] }, session: null });
    const u = makeUser(b.email, false, b.data ?? {}); codes.set(randomUUID(), u); return json(res, 200, { user: u, session: null });
  }
  if (url.pathname === "/auth/v1/token") {
    if (url.searchParams.get("grant_type") === "pkce") {
      const u = codes.get(b.auth_code); if (!u || typeof b.code_verifier !== "string" || b.code_verifier.length < 10) return json(res, 400, { code: "flow_state_not_found", msg: "Synthetic verification link rejected" });
      codes.delete(b.auth_code); u.email_confirmed_at = new Date().toISOString();
      assert.equal(run(`update auth.users set email_confirmed_at=${lit(u.email_confirmed_at)} where id=${lit(u.id)};`).status, 0);
      return json(res, 200, session(u));
    }
    const u = users.get(b.email);
    if (!u?.email_confirmed_at || b.password !== "Student-fixture-only-123456!") return json(res, 400, { code: "invalid_credentials", msg: "Synthetic credentials not accepted" });
    return json(res, 200, session(u));
  }
  if (url.pathname === "/auth/v1/user") return user ? json(res, 200, user) : json(res, 401, { code: "bad_jwt", msg: "Synthetic session required" });
  if (url.pathname === "/auth/v1/logout") { tokens.delete(req.headers.authorization?.replace(/^Bearer /, "")); return json(res, 200, {}); }
  if (url.pathname.startsWith("/rest/v1/rpc/")) {
    const name = url.pathname.split("/").at(-1); if (!rpc[name]) return json(res, 404, { code: "PGRST202" });
    const result = sqlResult(user, rpc[name](b));
    return result.error ? json(res, 400, { code: result.code, message: "Synthetic request denied" }) : json(res, 200, result.data);
  }
  const table = url.pathname.match(/^\/rest\/v1\/(student_operators|student_staff_memberships|student_staff_applications|student_pilot_memberships|student_signup_requests|student_profiles|student_schools)$/)?.[1];
  if (table && req.method === "GET") {
    const fields = (url.searchParams.get("select") ?? "").split(",");
    const allowed = table === "student_profiles" ? ["display_name", "username", "grade", "notice_version"]
      : table === "student_schools" ? ["name", "counselor_url", "counselor_instructions", "counselor_instructions_es", "time_zone"]
      : ["id", "user_id", "role", "status", "active", "school_id", "consent_verified_at"];
    if (!fields.length || !fields.every(f => allowed.includes(f))) return json(res, 400, {});
    const filter = table === "student_schools" ? `id=${lit(url.searchParams.get("id")?.replace(/^eq\./,""))}::uuid` : `user_id=${lit(user?.id)}`;
    const result = sqlResult(user, `(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (select ${fields.join(",")} from public.${table} where ${filter} ${url.searchParams.get("active") === "eq.true" ? "and active" : ""}) t)`);
    if (result.error) return json(res, 400, { code: result.code, message: "Synthetic query denied" });
    if (req.headers.accept?.includes("application/vnd.pgrst.object+json")) return result.data.length === 1
      ? json(res, 200, result.data[0]) : json(res, 406, { code: "PGRST116", details: `The result contains ${result.data.length} rows` });
    return json(res, 200, result.data);
  }
  return json(res, 404, { error: "No external providers or production data are available in this fixture." });
}).listen(port, "127.0.0.1", () => console.log(`Student signup fixture ready at 127.0.0.1:${port}. Real local SQL; modeled Auth/email. No external provider.`));
