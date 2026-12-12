"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { staffSignupOutcome } from "@/lib/student/staff-auth";
import { validStudentRequest, signupStateDTO, type SignupSchool, type SignupState } from "@/lib/student/signup";
import { studentFetch } from "@/lib/student/fetch-client";
import StudentBrand from "./StudentBrand";
import { StudentSafety } from "./StudentShell";
import { StudentLanguageProvider, StudentLanguageSwitch, useStudentLanguage } from "./StudentLanguage";

type Props = { enabled: boolean; schools: SignupSchool[]; initial: SignupState | null; signedIn: boolean; draft: { preferredName?: string; schoolId?: string; schoolName?: string }; error?: string };
export default function StudentSignup(props: Props) {
  return <StudentLanguageProvider><SignupForm {...props} /></StudentLanguageProvider>;
}
function SignupForm(props: Props) {
  const router = useRouter();
  const { language, t } = useStudentLanguage();
  const [state, setState] = useState(props.initial);
  const [preferredName, setName] = useState(props.draft.preferredName ?? "");
  const [schoolId, setSchool] = useState(props.draft.schoolId ?? "");
  const [schoolName, setSchoolName] = useState(props.draft.schoolName ?? "");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false); const [confirmation, setConfirmation] = useState(false);
  const [error, setError] = useState(props.error ?? ""); const [notice, setNotice] = useState<"" | "saved" | "checked">("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return; setBusy(true); setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    const request = { schoolId: schoolId === "not-listed" ? null : schoolId, ...(schoolId === "not-listed" ? { schoolName: schoolName.trim() } : {}), preferredName, acknowledged: form.get("acknowledged") === "on" };
    try {
      if (!validStudentRequest(request)) throw new Error(t("Enter your preferred name, choose a school, and read the request notice.", "Escribe tu nombre preferido, elige una escuela y lee el aviso."));
      if (!props.signedIn) {
        if (password.length < 12 || password.length > 128) throw new Error(t("Use a password between 12 and 128 characters.", "Usa una contraseña de 12 a 128 caracteres."));
        const result = await createClient().auth.signUp({ email: email.trim(), password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback`, data: { arize_student_signup: true, student_request_name: preferredName.trim(), student_request_school: schoolId, ...(schoolId === "not-listed" ? { student_request_school_name: schoolName.trim() } : {}) } } });
        const outcome = staffSignupOutcome(result);
        if (outcome === "error") throw new Error(t("Account setup could not be completed. Try again later, or sign in if you already registered.", "No se pudo crear la cuenta. Inténtalo más tarde o inicia sesión si ya te registraste."));
        setPassword("");
        if (outcome === "signed-in") { router.replace("/student/enrollment"); router.refresh(); return; }
        setConfirmation(true);
        return;
      }
      const response = await studentFetch("/api/student/enrollment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Your request was not saved.");
      setState(signupStateDTO(body.state));
      setNotice("saved");
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("Could not continue. Try again later.", "No se pudo continuar. Inténtalo más tarde.")); }
    finally { setBusy(false); }
  }
  async function refresh() {
    setBusy(true); setError("");
    try {
      const response = await studentFetch("/api/student/enrollment"); const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      const next = signupStateDTO(body.state); setState(next);
      if (next.accessReady) { router.replace("/student"); router.refresh(); return; }
      setNotice("checked");
    } catch { setError(t("Could not check your status. Try again later.", "No se pudo comprobar tu estado. Inténtalo más tarde.")); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setBusy(true); setError("");
    try { const result = await createClient().auth.signOut(); if (result.error) throw new Error(); router.replace("/student/sign-in"); router.refresh(); }
    catch { setError(t("Could not sign out. Try again.", "No se pudo cerrar la sesión. Inténtalo de nuevo.")); setBusy(false); }
  }
  const pending = state?.request;
  const noticeText = notice === "saved"
    ? t("Your request is saved. You do not need to submit it again.", "Tu solicitud está guardada. No necesitas enviarla de nuevo.")
    : notice === "checked" ? t("Status checked. Approval is not automatic; your pilot coordinator reviews requests.", "Estado actualizado. La coordinación del piloto revisa cada solicitud.") : "";
  return <div className="student-wrap student-auth-wrap" lang={language}>
    <header className="student-header"><Link className="student-brand" href="/student"><StudentBrand /></Link><StudentLanguageSwitch /></header>
    <main className="student-main student-narrow">
      <div className="student-intro"><p className="staff-eyebrow">{t("STUDENT ACCESS", "ACCESO ESTUDIANTIL")}</p>
        <h1>{pending ? pending.status === "pending" ? t("Your request is in.", "Recibimos tu solicitud.") : pending.status === "declined" ? t("Your request was not approved.", "Tu solicitud no fue aprobada.") : t("Check your school access.", "Revisa tu acceso escolar.") : t("Your school. Your space.", "Tu escuela. Tu espacio.")}</h1>
        <p>{t("Create an account, confirm your email, then submit your school request. A project administrator must verify and approve access.", "Crea una cuenta, confirma tu correo y envía tu solicitud escolar. Un administrador debe verificar y aprobar el acceso.")}</p></div>
      {error && <p role="alert" className="student-error">{error}</p>}{noticeText && <p role="status" className="student-success">{noticeText}</p>}
      {confirmation ? <section className="student-card"><h2>{t("Check your email.", "Revisa tu correo.")}</h2><p>{t("If this is a new account, open the Arize confirmation email in this same browser. You already chose your password. After confirming, review your school and submit your access request.", "Si es una cuenta nueva, abre el correo de confirmación de Arize en este mismo navegador. Ya elegiste tu contraseña. Después, confirma tu escuela y envía tu solicitud de acceso.")}</p><p>{t("Already registered or invited? Sign in with your existing password or use password setup. This does not create another account or approve access.", "¿Ya tienes cuenta o invitación? Inicia sesión con tu contraseña o usa la configuración de contraseña. Esto no crea otra cuenta ni aprueba acceso.")}</p><Link href="/student/sign-in">{t("Go to sign-in", "Ir a iniciar sesión")}</Link></section>
      : pending ? <section className="student-card"><h2>{pending.schoolName}</h2><p>{t("Preferred name", "Nombre preferido")}: {pending.preferredName}</p><p role="status">{pending.status === "pending" ? t("Awaiting administrator approval. Clarity, Goals and other student features stay locked until approval and consent review are complete.", "Pendiente de aprobación. Clarity, Metas y otras funciones siguen bloqueadas hasta completar la aprobación y revisión del consentimiento.") : pending.status === "declined" ? t("No school access was granted. Contact your pilot coordinator if you think your school or request details need correction.", "No se concedió acceso escolar. Consulta con la coordinación si necesitas corregir tu escuela o solicitud.") : t("Your request was approved. Access can still be paused or revoked. Check your current status below.", "Tu solicitud fue aprobada. El acceso puede pausarse o revocarse. Comprueba tu estado abajo.")}</p><button className="student-action" disabled={busy} onClick={refresh}>{t("Check approval status", "Comprobar estado")}</button><p className="staff-caption">{t("Need to correct your school? Contact your pilot coordinator. Creating another account is not needed.", "¿Necesitas corregir tu escuela? Consulta con la coordinación. No necesitas otra cuenta.")}</p></section>
      : !props.enabled || props.schools.length === 0 ? <section className="student-card"><h2>{t("Student requests are not open yet.", "Las solicitudes aún no están abiertas.")}</h2><p>{t("Your pilot coordinator must open your school for requests. Existing approved students can still sign in.", "La coordinación debe abrir las solicitudes de tu escuela. El alumnado aprobado puede iniciar sesión.")}</p></section>
      : props.signedIn && !state?.emailVerified ? <section className="student-card"><h2>{t("Confirm your email first.", "Confirma tu correo primero.")}</h2><p>{t("Open the confirmation email, then return here. No school access has been granted.", "Abre el correo de confirmación y vuelve aquí. No se ha concedido acceso escolar.")}</p><button className="student-secondary" disabled={busy} onClick={refresh}>{t("Check email status", "Comprobar correo")}</button></section>
      : <form className="student-card student-form" onSubmit={submit} aria-busy={busy}>
        <label>{t("Preferred name", "Nombre preferido")}<input value={preferredName} onChange={e => setName(e.target.value)} maxLength={50} autoComplete="given-name" required /></label>
        <label>{t("Your school", "Tu escuela")}<select value={schoolId} onChange={e => setSchool(e.target.value)} required><option value="">{t("Choose your school", "Elige tu escuela")}</option>{props.schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="not-listed">{t("My school isn’t listed", "Mi escuela no aparece")}</option></select></label>
        {schoolId === "not-listed" && <><label>{t("School name", "Nombre de la escuela")}<input value={schoolName} onChange={e => setSchoolName(e.target.value)} minLength={3} maxLength={160} autoComplete="organization" required /></label><p className="staff-caption">{t("Curtis will review your school request. This does not add a school or grant access. If your school cannot join the pilot, your request may not be approved. Do not include an address or private student information.", "Curtis revisará tu solicitud escolar. Esto no añade una escuela ni concede acceso. Si tu escuela no puede participar en el piloto, es posible que tu solicitud no se apruebe. No incluyas direcciones ni información privada del alumnado.")}</p></>}
        <p className="staff-caption">{t("Choosing a school is a request, not proof of enrollment. Do not choose a different school if yours is missing.", "Elegir una escuela no demuestra que estés inscrito. No elijas otra escuela si la tuya no aparece.")}</p>
        {!props.signedIn && <><label>{t("Email", "Correo electrónico")}<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" maxLength={254} required /></label><label>{t("Choose a password", "Elige una contraseña")}<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={12} maxLength={128} autoComplete="new-password" required /></label></>}
        <label className="student-check student-checkbox"><input type="checkbox" name="acknowledged" required />{t("I understand my preferred name, email and selected school are used to review this request. Email confirmation does not grant access or replace the required school/guardian consent process.", "Entiendo que mi nombre preferido, correo y escuela se usan para revisar esta solicitud. Confirmar el correo no concede acceso ni sustituye el consentimiento escolar o familiar requerido.")}</label>
        <button className="student-action" disabled={busy}>{busy ? t("Working…", "Procesando…") : props.signedIn ? t("Request school access", "Solicitar acceso escolar") : t("Create account & confirm email", "Crear cuenta y confirmar correo")}</button>
      </form>}
      {props.signedIn && !pending && <p><button className="student-secondary" disabled={busy} onClick={refresh}>{t("Already submitted? Check request status", "¿Ya la enviaste? Comprobar solicitud")}</button></p>}
      <div className="student-privacy-links"><Link href="/student/sign-in">{t("Already registered? Sign in", "¿Ya tienes cuenta? Inicia sesión")}</Link><Link href="/student/account-setup">{t("Password setup", "Configurar contraseña")}</Link></div>
      {props.signedIn && <button className="student-secondary" disabled={busy} onClick={signOut}>{t("Sign out", "Cerrar sesión")}</button>}
      <div className="student-privacy-links"><a href="https://amazegen.com/privacy.html" target="_blank" rel="noopener noreferrer">{t("Privacy policy", "Política de privacidad")}</a><a href="https://amazegen.com/terms.html" target="_blank" rel="noopener noreferrer">{t("Terms of use", "Términos de uso")}</a></div>
      <StudentSafety />
    </main>
  </div>;
}
