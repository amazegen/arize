import "server-only";
import { createClient } from "@supabase/supabase-js";
import { isStudentEdition } from "./policy";
import { deliverSignupApproval, type SignupEmailClaim } from "./signup-notification";

export async function notifyStudentApproval(requestId: string): Promise<string> {
  if (!isStudentEdition() || process.env.STUDENT_ENROLLMENT_NOTIFICATIONS_ENABLED !== "true" ||
      !process.env.RESEND_API_KEY || !process.env.STUDENT_ENROLLMENT_FROM || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return "not_configured";
  try {
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const claimed = await client.rpc("student_claim_signup_email", { p_request: requestId });
    if (claimed.error || !claimed.data) return "not_sent";
    const claim = claimed.data as SignupEmailClaim;
    let accepted = false;
    try {
      await deliverSignupApproval({ apiKey: process.env.RESEND_API_KEY, from: process.env.STUDENT_ENROLLMENT_FROM }, claim);
      accepted = true;
    } catch { /* Keep only bounded delivery state, never provider data. */ }
    const saved = await client.rpc("student_finish_signup_email", { p_request: claim.id, p_lease: claim.lease, p_accepted: accepted });
    return saved.error ? "not_confirmed" : accepted ? "accepted" : "failed";
  } catch { return "not_confirmed"; } // An email dependency must not roll back access.
}
