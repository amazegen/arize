"use client";
import { useCallback, useEffect, useState } from "react";
import { studentFetch } from "@/lib/student/fetch-client";
import { signupReviewChoice, type SignupReview, type SignupSchool } from "@/lib/student/signup";

export default function StudentSignupAdmin({ onSaved }: { onSaved: () => void }) {
  const [items, setItems] = useState<SignupReview[]>([]); const [schools, setSchools] = useState<SignupSchool[]>([]);
  const [page, setPage] = useState(0); const [hasMore, setMore] = useState(false);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false); const [edited, setEdited] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await studentFetch(`/api/student/operator/signup?page=${page}`, { signal });
    const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not load signup requests.");
    setItems(body.items); setSchools(body.schools); setMore(body.hasMore); setReady(true);
  }, [page]);
  useEffect(() => {
    const controller = new AbortController();
    void studentFetch(`/api/student/operator/signup?page=${page}`, { signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not load signup requests."); return body; })
      .then(body => { if (!controller.signal.aborted) { setItems(body.items); setSchools(body.schools); setMore(body.hasMore); setReady(true); } })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Requests unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page]);
  async function submit(event: React.FormEvent<HTMLFormElement>, payload: Record<string, unknown>) {
    event.preventDefault(); if (busy) return; setBusy(true); setError(""); setMessage("");
    const form = new FormData(event.currentTarget);
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    try {
      const choice = signupReviewChoice(button?.value);
      if (payload.action === "review" && choice === null) throw new Error("Choose Approve student access or Decline request explicitly. No decision was sent.");
      const response = await studentFetch("/api/student/operator/signup", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, reference: form.get("reference"), verified: form.get("verified") === "on",
          ...(payload.action === "school" ? { enabled: form.get("enabled") === "on" } : payload.action === "review" ? { approve: choice, resolvedSchoolId: choice ? form.get("resolvedSchoolId") || null : null } : { confirmed: form.get("confirmed") === "on" }) }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Change could not be confirmed. Refresh before retrying.");
      const mail = body.notification === "accepted" ? " Approval email accepted by the provider; inbox delivery is not guaranteed."
        : body.notification && body.notification !== "not_applicable" ? " Approval email is not confirmed. The student can sign in and check their status; see email status below." : "";
      setMessage(body.message + mail); setEdited(false); onSaved();
      try { await load(); } catch { setError("Your change was saved, but this list could not refresh. Reload before another action."); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save."); }
    finally { setBusy(false); }
  }
  async function refresh() {
    if (edited && !window.confirm("Discard unsaved signup-review changes and refresh the latest requests?")) return;
    setLoading(true); setReady(false); setError(""); setMessage("");
    try { await load(); setEdited(false); onSaved(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not refresh."); }
    finally { setLoading(false); }
  }
  return <div onChange={() => setEdited(true)}>
    <section className="op-panel"><h2>Student signup & approval</h2><p>Students create an account, verify their email, then submit a school request. Only the designated Project Administrator reviewer—Curtis for this rollout—can approve or decline requests. Teachers and counselors cannot approve students.</p>
      <p><a href="/student/sign-up" target="_blank" rel="noopener noreferrer">Open student signup page ↗</a></p>
      <p className="staff-caption">No school becomes available automatically. These controls do not authorize attendance, reporting, AI use or a new consent process. No chats, goals or emotional scores appear in this queue.</p>
      <button className="student-secondary" onClick={refresh} disabled={busy || loading}>Refresh signup requests</button>
    </section>
    {loading && <p role="status">Loading student signup requests…</p>}{error && <p role="alert" className="student-error">{error}</p>}{message && <p role="status" className="student-success">{message}</p>}
    {ready && <>
      <section className="op-panel"><h2>Schools accepting requests</h2><p>Publish only the school’s display name and identifier in the student selector. Keep schools closed until the pilot and review process are ready.</p>
        {schools.length === 0 && <p>Add a school in Schools first. No student signup is open.</p>}
        {schools.map(s => <form key={`${s.id}:${s.enabled}`} className="student-form op-access-request" onSubmit={e => submit(e, { action: "school", schoolId: s.id })}>
          <h3>{s.name}</h3><label className="student-check"><input type="checkbox" name="enabled" defaultChecked={s.enabled} />Accept student access requests for this school</label>
          <label>School signup review reference<input name="reference" minLength={3} maxLength={200} placeholder="Reference ID only—no student information" required /></label>
          <label className="student-check"><input type="checkbox" name="verified" required />I verified the school is ready for this signup and approval process. Opening requests does not approve students or authorize new collection.</label>
          <button className="student-secondary" disabled={busy || loading}>Save school signup setting</button>
        </form>)}
      </section>
      <section className="op-panel"><h2>Student access requests</h2><p>Pending requests first, followed by reviewed requests. Page {page + 1}, up to 50 per page. Approval requires independent school/identity and applicable consent review—not just the student’s selection.</p>
        {items.length === 0 && !loading && <p>No student access requests on this page.</p>}
        {items.map(r => <article className="op-details" key={`${r.id}:${r.revision}`}><h3>{r.preferredName}</h3><p>{r.email} · {r.schoolName}</p><p>Status: <strong>{r.status}</strong> · Requested {new Date(r.submittedAt).toLocaleString()}</p>
          {r.requestedSchoolName && <p className="staff-caption">School entered by student (unverified): {r.requestedSchoolName}. This does not create or approve a school.</p>}
          {r.status === "pending" ? <form className="student-form" onSubmit={e => submit(e, { action: "review", requestId: r.id, revision: r.revision })}>
            {!r.schoolId && <><label>Verified pilot school for approval<select name="resolvedSchoolId" defaultValue=""><option value="">Choose after verifying the school</option>{schools.filter(s => s.enabled).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><p className="staff-caption">Approval requires an existing verified school accepting requests. If this is a new school, verify and add it in Schools, then open its signup setting above and refresh this queue. Do not assign a different school just to approve the request. You may decline without selecting a school.</p></>}
            <label>Verification / consent-review reference<input name="reference" minLength={3} maxLength={200} placeholder="Reference ID only, not consent documents or private notes" required /></label>
            <label className="student-check"><input type="checkbox" name="verified" required />I verified this student’s identity and school affiliation. For approval, I also verified the applicable school/guardian consent process and current disclosures.</label>
            <div className="student-inline"><button className="student-action" value="approve" disabled={busy || loading}>Approve student access</button><button className="student-secondary" value="decline" disabled={busy || loading}>Decline request</button></div>
          </form> : <p className="staff-caption">This decision is recorded. Re-submitting cannot change schools or restore revoked access. Use reviewed enrollment tools for later revocation.</p>}
          {r.status === "approved" && <><p className="staff-caption">Approval email: {r.emailStatus === "accepted" ? "Accepted by provider (not an inbox-delivery guarantee)" : r.emailStatus.replaceAll("_", " ")} · {r.emailAttempts} of 3 attempts</p>
            {!["accepted", "sending"].includes(r.emailStatus) && r.emailAttempts < 3 && <form className="student-form" onSubmit={e => submit(e, { action: "notify", requestId: r.id })}><label className="student-check"><input type="checkbox" name="confirmed" required />Retry the generic approval email for this approved account. No private activity is included. Retries expire 23 hours after approval.</label><button className="student-secondary" disabled={busy || loading}>Retry approval email</button></form>}
          </>}
        </article>)}
        <div className="student-inline"><button className="student-secondary" disabled={page === 0 || busy || loading || edited} onClick={() => { setLoading(true); setReady(false); setError(""); setPage(p => p - 1); }}>Previous page</button><button className="student-secondary" disabled={!hasMore || busy || loading || edited} onClick={() => { setLoading(true); setReady(false); setError(""); setPage(p => p + 1); }}>Next page</button></div>
        {edited && <p className="staff-caption">Save your current form or reload to discard changes before changing pages.</p>}
      </section>
    </>}
  </div>;
}
