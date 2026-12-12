import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { verifiedAccountDestination } from "@/lib/student/account-server";
import { signupSchoolDTO, signupStateDTO } from "@/lib/student/signup";
import StudentSignup from "./StudentSignup";

export default async function StudentSignupPage() {
  const enabled = process.env.STUDENT_SELF_SIGNUP_ENABLED === "true";
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return <StudentSignup enabled={false} schools={[]} initial={null} signedIn={false} draft={{}} error="Student account setup is not configured yet." />;
  }
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (user) {
    const destination = await verifiedAccountDestination(client, user.id);
    if (!destination) return <StudentSignup enabled={false} schools={[]} initial={null} signedIn draft={{}} error="Your access could not be checked. Refresh before continuing." />;
    if (!["/student/enrollment", "/student/staff"].includes(destination)) redirect(destination);
  }
  const schools = enabled ? await client.rpc("student_signup_schools") : null;
  const state = user ? await client.rpc("student_signup_state") : null;
  const unavailable = Boolean(schools?.error || state?.error);
  // These auth metadata fields are untrusted form defaults, not assignments.
  const draft = { preferredName: typeof user?.user_metadata?.student_request_name === "string" ? user.user_metadata.student_request_name.slice(0,50) : "",
    schoolId: typeof user?.user_metadata?.student_request_school === "string" ? user.user_metadata.student_request_school : "",
    schoolName: typeof user?.user_metadata?.student_request_school_name === "string" ? user.user_metadata.student_request_school_name.slice(0,160) : "" };
  return <StudentSignup enabled={enabled && !unavailable} schools={signupSchoolDTO(schools?.data)} initial={state && !state.error ? signupStateDTO(state.data) : null}
    signedIn={Boolean(user)} draft={draft} error={unavailable ? "School requests are temporarily unavailable. Please try again later." : undefined} />;
}
