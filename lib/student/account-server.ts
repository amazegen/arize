import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountDestination } from "./account-destination";

export async function verifiedAccountDestination(client: SupabaseClient, userId: string) {
  const [operator, staff, student] = await Promise.all([
    client.from("student_operators").select("active").eq("user_id", userId).eq("active", true).maybeSingle(),
    client.from("student_staff_memberships").select("role").eq("user_id", userId).eq("active", true).maybeSingle(),
    client.from("student_pilot_memberships").select("status").eq("user_id", userId).maybeSingle(),
  ]);
  if (operator.error || staff.error || student.error) return null;
  const roles = { operator: operator.data?.active === true, staffRole: staff.data?.role ?? null, studentStatus: student.data?.status ?? null };
  if (roles.operator || roles.staffRole || roles.studentStatus) return accountDestination(roles);
  const request = await client.from("student_signup_requests").select("id").eq("user_id", userId).maybeSingle();
  // Older deployments without the new migration keep their existing routing.
  // An opted-in signup page fails closed independently if its schema is missing.
  if (request.error && !["42P01", "PGRST205"].includes(request.error.code)) return null;
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user || user.id !== userId) return null;
  // User-editable intent is ONLY a navigation/draft hint, never role, school,
  // consent or enrollment authorization. The request RPC revalidates everything.
  return accountDestination({ ...roles, studentRequest: Boolean(request.data) || user.user_metadata?.arize_student_signup === true });
}
