// Public DTOs never include consent references, counselor details or private activity.
export type SignupSchool = { id: string; name: string; enabled?: boolean };
export type SignupRequest = {
  id: string; revision: number; preferredName: string; schoolId: string | null;
  requestedSchoolName: string | null;
  schoolName: string; status: "pending" | "approved" | "declined";
  submittedAt: string;
};
export type SignupState = { emailVerified: boolean; accessReady: boolean; request: SignupRequest | null };
export type SignupReview = SignupRequest & { email: string; emailStatus: string; emailAttempts: number };
// Never interpret an implicit/unknown form submission as a decline.
export function signupReviewChoice(value: unknown): boolean | null {
  return value === "approve" ? true : value === "decline" ? false : null;
}
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function signupSchoolDTO(value: unknown, controls = false): SignupSchool[] {
  if (!Array.isArray(value)) return [];
  return value.filter(v => v && uuid(v.id) && typeof v.name === "string" && v.name.length <= 160)
    .map(v => ({ id: v.id, name: v.name, ...(controls ? { enabled: v.enabled === true } : {}) }));
}
export function validStudentRequest(value: Record<string, unknown>) {
  const school = uuid(value.schoolId) ? value.schoolName == null
    : value.schoolId === null && validRequestedSchoolName(value.schoolName);
  return school && typeof value.preferredName === "string" &&
    value.preferredName.trim().length >= 1 && value.preferredName.trim().length <= 50 &&
    !/[<>\r\n]/.test(value.preferredName) && value.acknowledged === true;
}
export function validRequestedSchoolName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 3 && value.trim().length <= 160 && !/[<>\r\n]/.test(value);
}
export function signupRequestDTO(value: unknown): SignupRequest | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!uuid(v.id) || !(uuid(v.schoolId) || (v.schoolId === null && validRequestedSchoolName(v.requestedSchoolName))) || !Number.isInteger(v.revision) || Number(v.revision) < 1 ||
      typeof v.preferredName !== "string" || typeof v.schoolName !== "string" ||
      typeof v.submittedAt !== "string" || !["pending", "approved", "declined"].includes(String(v.status))) return null;
  if (v.status === "approved" && !uuid(v.schoolId)) return null;
  return { id: v.id, schoolId: v.schoolId as string | null, requestedSchoolName: validRequestedSchoolName(v.requestedSchoolName) ? v.requestedSchoolName : null, preferredName: v.preferredName, schoolName: v.schoolName,
    status: v.status as SignupRequest["status"], revision: Number(v.revision), submittedAt: v.submittedAt };
}
export function signupStateDTO(value: unknown): SignupState {
  const v = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return { emailVerified: v.emailVerified === true, accessReady: v.accessReady === true, request: signupRequestDTO(v.request) };
}
export function signupQueueDTO(value: unknown) {
  const raw = value && typeof value === "object" && "items" in value && Array.isArray(value.items) ? value.items : [];
  const items: SignupReview[] = [];
  for (const row of raw.slice(0, 50)) {
    const r = signupRequestDTO(row);
    if (r && typeof row.email === "string") items.push({ ...r, email: row.email,
      emailStatus: ["pending", "sending", "accepted", "failed", "not_applicable"].includes(row.emailStatus) ? row.emailStatus : "pending",
      emailAttempts: Number.isInteger(row.emailAttempts) ? row.emailAttempts : 0 });
  }
  return { items, hasMore: raw.length > 50 };
}
export function validSignupReview(value: Record<string, unknown>) {
  return (value.resolvedSchoolId == null || uuid(value.resolvedSchoolId)) && uuid(value.requestId) && Number.isInteger(value.revision) && Number(value.revision) >= 1 &&
    typeof value.approve === "boolean" && value.verified === true && typeof value.reference === "string" &&
    value.reference.trim().length >= 3 && value.reference.trim().length <= 200;
}
