// Load ONLY into the local fixture app process, never a deployment.
const original = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !["3168", "3169"].includes(url.port)) throw new Error("Student fixture blocked external network request");
  return original(input, init);
};
