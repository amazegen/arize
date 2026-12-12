import { sameOrigin } from "../clarity/request-origin.ts";

// Signup-only bounded parser; does not change regular-app mutation handling.
export async function readSignupBody(request: Request): Promise<Record<string, unknown> | null> {
  if (!sameOrigin(request) || !request.headers.get("content-type")?.includes("application/json")) return null;
  const reader = request.body?.getReader(); if (!reader) return null;
  try {
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
  finally { reader.releaseLock(); }
}
