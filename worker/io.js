import { fail as fault } from "./moderation.js";
const MAX_JSON = 180000;
export function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    },
  });
}
export async function bounded(request, max) {
  if (Number(request.headers.get("Content-Length")) > max)
    fault(413, "This file is too large for the trial.");
  if (!request.body) fault(400, "A request body is required.");
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        fault(413, "This file is too large for the trial.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const p of parts) {
    result.set(p, offset);
    offset += p.length;
  }
  return result;
}
export async function payload(request) {
  try {
    return JSON.parse(
      new TextDecoder().decode(await bounded(request, MAX_JSON)),
    );
  } catch (e) {
    if (e.status) throw e;
    fault(400, "Check the submitted workspace.");
  }
}
export function sameOrigin(request, url) {
  if (request.headers.get("Origin") !== url.origin)
    fault(403, "Use the studio on this website.");
}
