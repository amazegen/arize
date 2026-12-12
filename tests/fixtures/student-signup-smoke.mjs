// HTTP + SDK acceptance against the matching modeled Auth/real-local-SQL fixture.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
if (!process.argv.includes("--synthetic-only")) throw new Error("Explicit fixture required");
const base = "http://127.0.0.1:3169", backend = "http://127.0.0.1:3168";
const school = "d2000000-0000-4000-8000-000000000001", password = "Student-fixture-only-123456!";
function account() {
  const jar = new Map();
  const client = () => createServerClient(backend, "fictional-student-only", { cookies: {
    getAll: () => [...jar].map(([name,value]) => ({ name,value })), setAll: rows => rows.forEach(({name,value}) => jar.set(name,value)),
  } });
  return { jar, client };
}
const headers = a => ({ Cookie: [...a.jar].map(([n,v]) => `${n}=${v}`).join("; ") });
async function call(a, path, body, expected = 200, origin = base) {
  const response = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { ...(a ? headers(a) : {}), ...(body === undefined ? {} : { Origin: origin, "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: "manual", signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, expected, `Unexpected ${path} status`);
  return response.headers.get("content-type")?.includes("application/json") ? response.json() : response;
}
async function signupAndConfirm(email, unlisted = false) {
  const a = account();
  const signed = await a.client().auth.signUp({ email, password, options: { emailRedirectTo: base + "/auth/callback", data: { arize_student_signup: true, student_request_school: unlisted ? "not-listed" : school, student_request_name: "Synthetic applicant", ...(unlisted ? { student_request_school_name: "Fictional unlisted school" } : {}) } } });
  assert.equal(signed.error, null); assert.equal(signed.data.session, null);
  assert.equal((await a.client().auth.signInWithPassword({ email, password })).data.session, null);
  const mail = await (await fetch(backend + "/fixture/inbox")).json();
  const link = mail.items.find(item => item.email === email)?.link; assert.ok(link);
  const confirmed = await fetch(link, { headers: headers(a), redirect: "manual" });
  assert.equal(confirmed.status, 307);
  for (const line of confirmed.headers.getSetCookie()) { const pair = line.split(";")[0], at = pair.indexOf("="); a.jar.set(pair.slice(0,at), pair.slice(at+1)); }
  const target = new URL(confirmed.headers.get("location"), base);
  assert.equal(target.origin, base); assert.equal(target.pathname, "/student/enrollment");
  assert.equal((await fetch(link, { headers: headers(a), redirect: "manual" })).status, 307);
  assert.match((await call(a, "/api/student/account")).destination, /^\/student\/enrollment$/);
  return a;
}
let stage = "signup";
try {
  const page = await call(null, "/student/sign-up");
  const markup = await page.text();
  assert.match(markup, /Your school\. Your space\./); assert.match(markup, /Fictional Pilot High School/);
  assert.match(markup, /name="acknowledged"/); assert.match(markup, /Privacy policy/);
  const email = `signup-http-${randomUUID()}@example.test`, a = await signupAndConfirm(email);
  stage = "pending";
  await call(null, "/api/student/enrollment", { schoolId: school, preferredName: "Synthetic", acknowledged: true }, 401);
  const request = { schoolId: school, preferredName: "Synthetic applicant", acknowledged: true };
  await call(a, "/api/student/enrollment", request, 403, "https://foreign.example.test");
  await call(a, "/api/student/enrollment", { ...request, preferredName: "x".repeat(3000) }, 400);
  const saved = await call(a, "/api/student/enrollment", request); assert.equal(saved.state.request.status, "pending");
  const repeated = await call(a, "/api/student/enrollment", request); assert.equal(repeated.state.request.id, saved.state.request.id);
  await call(a, "/api/student?day=2026-12-11", undefined, 403);
  await call(a, "/api/student/history", undefined, 403);
  await call(a, "/api/student/operator/signup", undefined, 403);
  const accidentalStaff = await call(a, "/student/staff", undefined, 307);
  assert.equal(new URL(accidentalStaff.headers.get("location"), base).pathname, "/student/enrollment");
  console.log("PASS modeled signup/email confirmation, pending routing, bounded same-origin requests and private-feature denial");
  stage = "reviewer";
  const other = account(); assert.equal((await other.client().auth.signInWithPassword({ email: "other-admin@example.test", password })).error, null);
  await call(other, "/api/student/operator/signup", undefined, 403);
  const reviewer = account(); assert.equal((await reviewer.client().auth.signInWithPassword({ email: "reviewer@example.test", password })).error, null);
  const queue = await call(reviewer, "/api/student/operator/signup");
  const row = queue.items.find(item => item.email === email); assert.ok(row);
  const dashboard = await call(reviewer, "/student/operator?view=students");
  assert.match(await dashboard.text(), /Student signup/);
  const decision = { action: "review", requestId: row.id, revision: row.revision, approve: true, reference: "Synthetic verification", verified: true };
  await call(reviewer, "/api/student/operator/signup", { ...decision, verified: false }, 400);
  await call(reviewer, "/api/student/operator/signup", { ...decision, revision: 99 }, 409);
  const approved = await call(reviewer, "/api/student/operator/signup", decision); assert.equal(approved.notification, "not_configured");
  await call(reviewer, "/api/student/operator/signup", decision);
  assert.equal((await call(a, "/api/student/account")).destination, "/student");
  assert.equal((await call(a, "/api/student/enrollment")).state.accessReady, true);
  const onboarding = await (await call(a, "/student")).text();
  assert.doesNotMatch(onboarding, /onboarding is temporarily unavailable|pilot setup is not ready/);
  assert.match(onboarding, /Preferred name|What should we call you|Your name/);
  await call(a, "/api/student", { action: "not-real" }, 400);
  console.log("PASS designated-only approval, verified consent review, stale/replay handling, approved routing and access independent of mail configuration");
  stage = "declined";
  const declined = await signupAndConfirm(`signup-declined-${randomUUID()}@example.test`);
  const pending = await call(declined, "/api/student/enrollment", request);
  await call(reviewer, "/api/student/operator/signup", { ...decision, requestId: pending.state.request.id, revision: 1, approve: false });
  assert.equal((await call(declined, "/api/student/enrollment")).state.request.status, "declined");
  await call(declined, "/api/student?day=2026-12-11", undefined, 403);
  await call(declined, "/api/student/enrollment", request, 409);
  const duplicate = await account().client().auth.signUp({ email, password });
  assert.equal(duplicate.data.user.identities.length, 0);
  assert.equal((await a.client().auth.signInWithPassword({ email, password })).error, null);
  console.log("PASS declined access denial, duplicate request/account guidance and existing password preservation (modeled Auth only)");
  stage = "unlisted school";
  const unlistedEmail = `signup-unlisted-${randomUUID()}@example.test`, unlisted = await signupAndConfirm(unlistedEmail, true);
  const draft = await (await call(unlisted, "/student/enrollment")).text();
  assert.match(draft, /not-listed/); assert.match(draft, /Fictional unlisted school/);
  const unlistedRequest = { schoolId: null, schoolName: "Fictional unlisted school", preferredName: "Synthetic applicant", acknowledged: true };
  await call(unlisted, "/api/student/enrollment", { ...unlistedRequest, schoolId: school }, 400);
  await call(unlisted, "/api/student/enrollment", { ...unlistedRequest, schoolName: "<invalid>" }, 400);
  const unlistedSaved = await call(unlisted, "/api/student/enrollment", unlistedRequest);
  assert.equal(unlistedSaved.state.request.schoolId, null); assert.equal(unlistedSaved.state.request.requestedSchoolName, unlistedRequest.schoolName);
  assert.equal(unlistedSaved.state.accessReady, false);
  assert.equal((await call(unlisted, "/api/student/enrollment", unlistedRequest)).state.request.id, unlistedSaved.state.request.id);
  await call(unlisted, "/api/student/history", undefined, 403);
  const unlistedDecision = { ...decision, requestId: unlistedSaved.state.request.id, revision: 1 };
  await call(other, "/api/student/operator/signup", { ...unlistedDecision, resolvedSchoolId: school }, 403);
  await call(reviewer, "/api/student/operator/signup", unlistedDecision, 403);
  assert.equal((await call(unlisted, "/api/student/enrollment")).state.request.status, "pending");
  await call(reviewer, "/api/student/operator/signup", { ...unlistedDecision, resolvedSchoolId: school });
  const resolved = (await call(unlisted, "/api/student/enrollment")).state;
  assert.equal(resolved.accessReady, true); assert.equal(resolved.request.schoolId, school);
  assert.equal(resolved.request.requestedSchoolName, unlistedRequest.schoolName);
  assert.doesNotMatch(await (await call(unlisted, "/student")).text(), /onboarding is temporarily unavailable|pilot setup is not ready/);
  console.log("PASS unlisted-school draft, bounded request, no automatic access, reviewer-only verified-school resolution and approved onboarding");
} catch (error) {
  console.error(`FAIL ${stage}: ${error.message} expected=${error.expected ?? "?"} actual=${error.actual ?? "?"} (no credentials or provider data)`); process.exitCode = 1;
}
