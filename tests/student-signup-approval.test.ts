import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signupSchoolDTO, signupStateDTO, signupQueueDTO, validStudentRequest, validSignupReview, signupReviewChoice } from "../lib/student/signup.ts";
import { accountDestination } from "../lib/student/account-destination.ts";
import { deliverSignupApproval } from "../lib/student/signup-notification.ts";
import { studentAuthOrigin } from "../lib/student/auth-origin.ts";
import { readSignupBody } from "../lib/student/signup-body.ts";
const id = "d1000000-0000-4000-8000-000000000001";
const row = { id, revision: 1, preferredName: "Synthetic", schoolId: id, schoolName: "Synthetic school", status: "pending", submittedAt: new Date(0).toISOString() };
test("a missing or unknown submitter cannot implicitly decline a student request", () => {
  assert.equal(signupReviewChoice("approve"), true); assert.equal(signupReviewChoice("decline"), false);
  for (const choice of [undefined, null, "", "false", false, "delete", "review"]) assert.equal(signupReviewChoice(choice), null);
});
test("stale-review recovery remains available without silently discarding unsaved forms", () => {
  const admin = readFileSync(new URL("../components/student/StudentSignupAdmin.tsx", import.meta.url), "utf8");
  assert.match(admin, /onClick=\{refresh\} disabled=\{busy \|\| loading\}/);
  assert.match(admin, /edited && !window.confirm/);
  assert.match(admin, /setReady\(false\)/);
  const student = readFileSync(new URL("../components/student/StudentSignup.tsx", import.meta.url), "utf8");
  assert.match(student, /Already submitted\? Check request status/);
});
test("signup success notices are translated at render time when language changes", () => {
  const student = readFileSync(new URL("../components/student/StudentSignup.tsx", import.meta.url), "utf8");
  assert.match(student, /setNotice\("saved"\)/); assert.match(student, /setNotice\("checked"\)/);
  assert.doesNotMatch(student, /setNotice\(t\(/);
  assert.match(student, /\{noticeText\}/);
});
test("student confirmation keeps the public hostname and ignores forwarded-host injection", () => {
  assert.equal(studentAuthOrigin(new Request("http://localhost:3169/auth/callback", { headers: { host: "127.0.0.1:3169", "x-forwarded-host": "evil.example" } })), "http://127.0.0.1:3169");
  for (const host of ["", "evil.example/path", "user@evil.example"]) assert.equal(studentAuthOrigin(new Request("https://localhost/auth/callback", { headers: { host } })), null);
});
test("signup body requires exact browser origin and bounds actual bytes", async () => {
  const make = (body: string, origin = "http://127.0.0.1:3169") => new Request("http://localhost:3169/api/student/enrollment", { method: "POST", headers: { host: "127.0.0.1:3169", origin, "content-type": "application/json" }, body });
  assert.deepEqual(await readSignupBody(make('{"test":true}')), { test: true });
  assert.equal(await readSignupBody(make('{"test":true}', "https://evil.example")), null);
  assert.equal(await readSignupBody(make(JSON.stringify({ test: "x".repeat(2048) }))), null);
  assert.equal(await readSignupBody(make('[]')), null); assert.equal(await readSignupBody(make('bad')), null);
});
test("signup accepts a bounded school request, never self-supplied approval or role", () => {
  assert.equal(validStudentRequest({ schoolId: id, preferredName: "Synthetic", acknowledged: true }), true);
  for (const changed of [{ schoolId: "not-uuid" }, { preferredName: "" }, { preferredName: "x".repeat(51) }, { preferredName: "<script>" }, { acknowledged: false }]) {
    assert.equal(validStudentRequest({ schoolId: id, preferredName: "Synthetic", acknowledged: true, ...changed }), false);
  }
  assert.equal(validSignupReview({ requestId: id, revision: 1, approve: true, reference: "case-123", verified: true }), true);
  for (const changed of [{ revision: "1" }, { revision: -1 }, { verified: false }, { approve: "true" }, { reference: "" }]) assert.equal(validSignupReview({ requestId: id, revision: 1, approve: true, reference: "case-123", verified: true, ...changed }), false);
});
test("unlisted schools require a bounded name and cannot mix an existing school ID", () => {
  const request = { schoolId: null, schoolName: "Fictional unlisted high school", preferredName: "Synthetic", acknowledged: true };
  assert.equal(validStudentRequest(request), true);
  for (const schoolName of [null, "", "  ", "xy", "x".repeat(161), "<script>", "School\nPrivate details"]) assert.equal(validStudentRequest({ ...request, schoolName }), false);
  assert.equal(validStudentRequest({ ...request, schoolId: id }), false);
  assert.equal(validSignupReview({ requestId: id, revision: 1, approve: true, reference: "review", verified: true, resolvedSchoolId: id }), true);
  assert.equal(validSignupReview({ requestId: id, revision: 1, approve: true, reference: "review", verified: true, resolvedSchoolId: "arbitrary" }), false);
});
test("unlisted-school DTO preserves the requested label but cannot claim approved access without a school", () => {
  const pending = { ...row, schoolId: null, requestedSchoolName: "Fictional missing school", schoolName: "Fictional missing school", secret: "no" };
  assert.equal(signupStateDTO({ request: pending }).request?.schoolId, null);
  assert.equal(signupStateDTO({ request: pending }).request?.requestedSchoolName, "Fictional missing school");
  assert.doesNotMatch(JSON.stringify(signupStateDTO({ request: pending })), /secret/);
  assert.equal(signupStateDTO({ request: { ...pending, status: "approved" } }).request, null);
  assert.equal(signupQueueDTO({ items: [{ ...pending, email: "synthetic@example.test" }] }).items.length, 1);
});
test("unlisted school controls preserve draft metadata and require explicit reviewer resolution", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(read("components/student/StudentSignup.tsx"), /My school isn’t listed/);
  assert.match(read("components/student/StudentSignup.tsx"), /student_request_school_name/);
  assert.match(read("components/student/StudentSignupPage.tsx"), /student_request_school_name/);
  assert.match(read("components/student/StudentSignupAdmin.tsx"), /Verified pilot school for approval/);
  assert.match(read("app/api/student/operator/signup/route.ts"), /p_school: body.resolvedSchoolId \?\? null/);
});
test("signup DTOs whitelist school/request fields and bound the review page", () => {
  assert.deepEqual(signupSchoolDTO([{ id, name: "School", counselorEmail: "private", enabled: true }]), [{ id, name: "School" }]);
  assert.deepEqual(signupSchoolDTO([{ id, name: "School", counselorEmail: "private", enabled: true }], true), [{ id, name: "School", enabled: true }]);
  assert.equal(signupStateDTO({ emailVerified: true, accessReady: false, request: { ...row, email_lease: "private", review_reference: "private", chat: "private" } }).request?.id, id);
  assert.doesNotMatch(JSON.stringify(signupStateDTO({ emailVerified: true, request: { ...row, chat: "private" } })), /private|chat/);
  assert.deepEqual(signupStateDTO(null), { emailVerified: false, accessReady: false, request: null });
  const queue = signupQueueDTO({ items: Array.from({ length: 51 }, () => ({ ...row, email: "synthetic@example.test", chat: "private", emailStatus: "failed", emailAttempts: 1 })) });
  assert.equal(queue.items.length, 50); assert.equal(queue.hasMore, true); assert.doesNotMatch(JSON.stringify(queue), /private|chat/);
});
test("student request routing never supersedes existing roles or active enrollment", () => {
  assert.equal(accountDestination({ operator: false, staffRole: null, studentStatus: null, studentRequest: true }), "/student/enrollment");
  assert.equal(accountDestination({ operator: true, staffRole: null, studentStatus: null, studentRequest: true }), "/student/operator");
  assert.equal(accountDestination({ operator: false, staffRole: "teacher", studentStatus: null, studentRequest: true }), "/student/teacher");
  assert.equal(accountDestination({ operator: false, staffRole: null, studentStatus: "active", studentRequest: true }), "/student");
});
test("approval notification is generic, idempotent, bounded, and never changes access", async () => {
  let calls = 0;
  const claim = { id, revision: 2, email: "synthetic@example.test", lease: id };
  const fetcher: typeof fetch = async (url, init) => {
    calls++; assert.equal(url, "https://api.resend.com/emails");
    assert.equal(new Headers(init?.headers).get("Idempotency-Key"), `arize-student-approved/${id}/2`);
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.to, ["synthetic@example.test"]); assert.match(body.text, /students\.arizeapp\.com\/student\/sign-in/);
    assert.doesNotMatch(body.text, /Synthetic school|lease|case-123/); assert.ok(init?.signal);
    return Response.json({ id: "synthetic-provider-id" });
  };
  await deliverSignupApproval({ apiKey: "fictional", from: "Arize <fictional@example.test>" }, claim, fetcher);
  assert.equal(calls, 1);
  await assert.rejects(deliverSignupApproval({ apiKey: "fictional", from: "fictional@example.test" }, claim, async () => Response.json({ private: "provider detail" }, { status: 429 })), /Approval email was not accepted/);
});
test("signup routes and migration preserve edition, same-origin, verified-email and reviewer boundaries", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const route = read("app/api/student/enrollment/route.ts"), review = read("app/api/student/operator/signup/route.ts");
  assert.match(route, /isStudentEdition\(\)/); assert.match(route, /STUDENT_SELF_SIGNUP_ENABLED/); assert.match(route, /email_confirmed_at/);
  assert.match(route, /sameOrigin\(request\)/); assert.match(route, /readSignupBody\(request\)/);
  assert.match(review, /student_signup_review_allowed/); assert.match(review, /validSignupReview/); assert.doesNotMatch(review, /console\.(log|error)/);
  const sql = read("supabase/migrations/20261212030117_student_self_signup_approval.sql");
  assert.match(sql, /student_admin_private\.is_operator\(\) and exists/);
  assert.match(sql, /email_confirmed_at is not null/); assert.match(sql, /p_revision/); assert.match(sql, /for update/);
  assert.match(sql, /from public,anon,authenticated/); assert.match(sql, /23 hours/);
  assert.doesNotMatch(sql, /insert into public\.student_signup_reviewers\s+values/i);
  const page = read("components/student/StudentSignup.tsx");
  assert.match(page, /staffSignupOutcome/); assert.match(page, /\/auth\/callback/); assert.match(page, /StudentSafety/);
  assert.doesNotMatch(page, /localStorage|sessionStorage|console\.(log|error)/);
});
