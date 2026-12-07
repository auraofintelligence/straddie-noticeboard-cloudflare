import { TRUSTED_KEYS } from "./studio-trust.js";
const encoder = new TextEncoder();
export const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256(value) {
  return hex(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        typeof value === "string" ? encoder.encode(value) : value,
      ),
    ),
  );
}
export function unbase64(value) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9_-]+$/.test(value) ||
    value.length > 200
  )
    throw new Error("Invalid signature.");
  return Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
}
export async function verifyDocument(envelope) {
  if (
    !envelope ||
    typeof envelope.payload !== "string" ||
    envelope.payload.length > 220000 ||
    !TRUSTED_KEYS[envelope.keyId]
  )
    throw new Error("This display package has no trusted signature.");
  const key = await crypto.subtle.importKey(
    "jwk",
    TRUSTED_KEYS[envelope.keyId],
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    unbase64(envelope.signature),
    encoder.encode(envelope.payload),
  );
  if (!valid)
    throw new Error(
      "The approved content has changed or its signature is invalid.",
    );
  return JSON.parse(envelope.payload);
}
export async function verifyEnvelope(envelope, { workspaceId, screenId } = {}) {
  const value = await verifyDocument(envelope);
  if (
    value.schema !== "snn-display.v2" ||
    value.studioId !== workspaceId ||
    value.screenId !== screenId ||
    !Number.isSafeInteger(value.version) ||
    value.version < 0 ||
    !Number.isFinite(Date.parse(value.issuedAt))
  )
    throw new Error("This signed package belongs to a different display.");
  return value;
}
export async function verifiedBlob(url, expected) {
  if (
    !expected ||
    !/^[a-f0-9]{64}$/.test(expected.sha256) ||
    !Number.isInteger(expected.bytes) ||
    expected.bytes < 1 ||
    expected.bytes > 8 * 1024 * 1024
  )
    throw new Error("This media has no approved fingerprint.");
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok || !response.body)
    throw new Error("Approved media is unavailable.");
  const reader = response.body.getReader(),
    parts = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > expected.bytes) {
        await reader.cancel();
        throw new Error("The media file has changed.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (size !== expected.bytes) throw new Error("The media file is incomplete.");
  const bytes = new Uint8Array(size);
  let i = 0;
  for (const part of parts) {
    bytes.set(part, i);
    i += part.length;
  }
  if ((await sha256(bytes)) !== expected.sha256)
    throw new Error("The media fingerprint does not match its approval.");
  return new Blob([bytes], { type: expected.mime });
}
export async function verifyAudit(entries) {
  let previous = "",
    seq = 0;
  for (const entry of entries) {
    const key = TRUSTED_KEYS[entry.keyId];
    if (!key || typeof entry.payload !== "string") return false;
    const value = JSON.parse(entry.payload);
    if (
      value.previousHash !== previous ||
      value.seq !== seq + 1 ||
      (await sha256(entry.payload)) !== entry.hash
    )
      return false;
    const imported = await crypto.subtle.importKey(
      "jwk",
      key,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    if (
      !(await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        imported,
        unbase64(entry.signature),
        encoder.encode(entry.payload),
      ))
    )
      return false;
    previous = entry.hash;
    seq = value.seq;
  }
  return true;
}
