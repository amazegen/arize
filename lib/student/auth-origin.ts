// Next may bind Request.url to an internal localhost even when the browser uses
// another hostname. Preserve the incoming public Host, never forwarded headers.
export function studentAuthOrigin(request: Request) {
  const url = new URL(request.url), host = request.headers.get("host");
  if (!host || !/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host) || !["http:", "https:"].includes(url.protocol)) return null;
  try { return new URL(`${url.protocol}//${host}`).origin; } catch { return null; }
}
