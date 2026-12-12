export type SignupEmailClaim = { id: string; revision: number; email: string; lease: string };
// No school name, student name, consent reference or private activity in email.
export async function deliverSignupApproval(config: { apiKey: string; from: string }, claim: SignupEmailClaim, fetcher: typeof fetch = fetch) {
  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json",
      "Idempotency-Key": `arize-student-approved/${claim.id}/${claim.revision}` },
    body: JSON.stringify({ from: config.from, to: [claim.email], subject: "Arize Student: your access is ready",
      text: "Your Arize Student Edition access has been approved.\n\nSign in with the email and password you already chose: https://students.arizeapp.com/student/sign-in\n\nYou will complete student onboarding before using your workspace. If you forgot your password, use password setup on the sign-in page. Arize is not an emergency service.\n\nTu acceso a Arize Student Edition está aprobado. Inicia sesión con tu correo y contraseña en el enlace de arriba y completa la bienvenida. No necesitas crear otra cuenta. Arize no es un servicio de emergencias.\n\nArize Student Edition · AmazeGen" }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Approval email was not accepted");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("id" in data) || typeof data.id !== "string" || !data.id) throw new Error("Approval email was not accepted");
}
