import { createClient } from "@/lib/supabase/server";
import { isStudentEdition } from "@/lib/student/policy";
import { studentNoStore } from "@/lib/student/server";
import { readSignupBody } from "@/lib/student/signup-body";
import { sameOrigin } from "@/lib/clarity/request-origin";
import { signupSchoolDTO, signupStateDTO, validStudentRequest } from "@/lib/student/signup";

export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: studentNoStore });
export async function GET() {
  if (!isStudentEdition()) return reply({ error: "Not found" }, 404);
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return reply({ error: "Please sign in." }, 401);
  const state = await client.rpc("student_signup_state");
  if (state.error) return reply({ error: "Your request status could not be loaded. Try again later." }, 503);
  const schools = process.env.STUDENT_SELF_SIGNUP_ENABLED === "true" ? await client.rpc("student_signup_schools") : null;
  if (schools?.error) return reply({ error: "School selection is temporarily unavailable." }, 503);
  return reply({ state: signupStateDTO(state.data), schools: signupSchoolDTO(schools?.data), acceptingRequests: process.env.STUDENT_SELF_SIGNUP_ENABLED === "true" });
}
export async function POST(request: Request) {
  if (!isStudentEdition()) return reply({ error: "Not found" }, 404);
  if (process.env.STUDENT_SELF_SIGNUP_ENABLED !== "true") return reply({ error: "New student requests are currently paused." }, 503);
  if (!sameOrigin(request)) return reply({ error: "Open this form in Arize." }, 403);
  const body = await readSignupBody(request);
  if (!body || !validStudentRequest(body)) return reply({ error: "Choose your school, enter a preferred name, and acknowledge the request notice." }, 400);
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return reply({ error: "Please sign in." }, 401);
  if (!user.email_confirmed_at || user.is_anonymous) return reply({ error: "Confirm your email before requesting school access." }, 403);
  const result = await client.rpc("student_request_school_access", { p_school: body.schoolId, p_name: (body.preferredName as string).trim(), p_school_name: body.schoolId === null ? (body.schoolName as string).trim() : null });
  if (result.error) return reply({ error: result.error.code === "23505" ? "A request already exists. Refresh its status or contact your pilot coordinator for corrections." : "Could not submit. Check whether this account already has access or your school has paused requests." }, result.error.code === "23505" ? 409 : 403);
  return reply({ state: signupStateDTO(result.data) });
}
