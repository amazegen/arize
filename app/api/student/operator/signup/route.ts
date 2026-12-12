import { getOperationsSession } from "@/lib/student/operations-server";
import { studentNoStore } from "@/lib/student/server";
import { readSignupBody } from "@/lib/student/signup-body";
import { sameOrigin } from "@/lib/clarity/request-origin";
import { signupQueueDTO, signupSchoolDTO, validSignupReview } from "@/lib/student/signup";
import { validId } from "@/lib/student/features";
import { notifyStudentApproval } from "@/lib/student/signup-notification-server";

export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: studentNoStore });
export async function GET(request: Request) {
  const session = await getOperationsSession();
  if (!session.ok) return reply({ error: session.error }, session.status);
  if (!session.state.operator) return reply({ error: "Project administrator access required." }, 403);
  const raw = new URL(request.url).searchParams.get("page") ?? "0";
  if (!/^\d{1,4}$/.test(raw) || Number(raw) > 1000) return reply({ error: "Invalid page." }, 400);
  const [queue, schools] = await Promise.all([
    session.supabase.rpc("student_signup_review_queue", { p_page: Number(raw) }),
    session.supabase.rpc("student_signup_school_controls"),
  ]);
  if (queue.error || schools.error) return reply({ error: "Student signup review is restricted to the designated project reviewer (Curtis). If setup is pending, contact your engineer." }, queue.error?.code === "42501" || schools.error?.code === "42501" ? 403 : 503);
  return reply({ ...signupQueueDTO(queue.data), schools: signupSchoolDTO(schools.data, true) });
}
export async function POST(request: Request) {
  const session = await getOperationsSession();
  if (!session.ok) return reply({ error: session.error }, session.status);
  if (!session.state.operator) return reply({ error: "Project administrator access required." }, 403);
  if (!sameOrigin(request)) return reply({ error: "Open this form in Arize." }, 403);
  const allowed = await session.supabase.rpc("student_signup_review_allowed");
  if (allowed.error || allowed.data !== true) return reply({ error: "Only the designated project reviewer can manage student signup requests." }, 403);
  const body = await readSignupBody(request);
  if (!body) return reply({ error: "Invalid request." }, 400);
  if (body.action === "school") {
    if (!validId(body.schoolId) || typeof body.enabled !== "boolean" || body.verified !== true || typeof body.reference !== "string" || body.reference.trim().length < 3 || body.reference.length > 200) return reply({ error: "Verify the school and enter its review reference." }, 400);
    const result = await session.supabase.rpc("student_signup_school_controls", { p_school: body.schoolId, p_enabled: body.enabled, p_reference: body.reference.trim() });
    return result.error ? reply({ error: "School signup settings were not saved." }, 400) : reply({ message: "School signup setting saved. This does not enroll students or authorize data collection." });
  }
  if (body.action === "notify") {
    if (!validId(body.requestId) || body.confirmed !== true) return reply({ error: "Confirm the notification retry." }, 400);
    return reply({ notification: await notifyStudentApproval(body.requestId), message: "Notification attempt checked. Review its status; no enrollment was changed." });
  }
  if (body.action !== "review" || !validSignupReview(body)) return reply({ error: "Verify the student, school and applicable consent process, then enter a review reference." }, 400);
  const result = await session.supabase.rpc("student_review_signup", { p_request: body.requestId, p_revision: body.revision,
    p_approve: body.approve, p_reference: (body.reference as string).trim(), p_verified: true, p_school: body.resolvedSchoolId ?? null });
  if (result.error) return reply({ error: "The request changed or verification failed. Refresh before reviewing again." }, result.error.code === "40001" ? 409 : 403);
  const notification = body.approve ? await notifyStudentApproval(body.requestId as string) : "not_applicable";
  return reply({ message: body.approve ? "Student approved. They can sign in and complete onboarding." : "Request declined. No student access was granted.", notification });
}
