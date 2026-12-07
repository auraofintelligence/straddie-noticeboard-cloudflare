import { SIGNING_KEY_ID } from "../public/studio-trust.js";
import { sha256 } from "../public/studio-integrity.js";
export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
export function noExtra(value, keys) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !keys.includes(k))
  )
    fail(400, "This request contains unsupported fields.");
}
export async function sign(env, payload) {
  if (!env.SNN_SIGNING_KEY)
    fail(503, "The publishing signature is not configured.");
  const key = await crypto.subtle.importKey(
    "jwk",
    JSON.parse(env.SNN_SIGNING_KEY),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      new TextEncoder().encode(payload),
    ),
  );
  return {
    payload,
    signature: btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", ""),
    keyId: SIGNING_KEY_ID,
  };
}
const AUTH_PATHS = new Set([
  "/api/auth/session",
  "/api/auth/logout",
  "/api/auth/password/login/options",
  "/api/auth/password/login/verify",
]);
const AUTH_ASSETS = new Set([
  "/password-crypto-worker.js",
  "/vendor/opaque-browser.js",
  "/vendor/Opaque-LICENSE.txt",
]);
export const isAuthPath = (path) =>
  AUTH_PATHS.has(path) || AUTH_ASSETS.has(path);
function upstreamHeaders(request, { mutation = false } = {}) {
  const headers = new Headers();
  headers.set("Accept", "application/json");
  const cookies = (request.headers.get("Cookie") || "")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => /^__Host-ready_(?:session|password_ceremony)=/.test(s));
  if (cookies.length) headers.set("Cookie", cookies.join("; "));
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) headers.set("CF-Connecting-IP", ip);
  if (mutation) {
    headers.set("Origin", "https://readysetco-op.com");
    headers.set("Sec-Fetch-Site", "same-origin");
    headers.set("Content-Type", "application/json");
  }
  return headers;
}
export async function authProxy(request, env, url) {
  if (!env.READY_PORTAL?.fetch)
    fail(503, "Ready SETCO sign-in is not connected.");
  const asset = AUTH_ASSETS.has(url.pathname);
  const allowed =
    asset || url.pathname === "/api/auth/session"
      ? request.method === "GET"
      : request.method === "POST";
  if (!allowed) fail(405, "Use a supported sign-in action.");
  const mutation = request.method === "POST";
  if (
    mutation &&
    (request.headers.get("Origin") !== url.origin ||
      request.headers.get("Sec-Fetch-Site") === "cross-site")
  )
    fail(403, "Sign in through this website.");
  if (mutation && Number(request.headers.get("Content-Length")) > 12288)
    fail(413, "The sign-in request is too large.");
  let body;
  if (mutation) {
    const reader = request.body?.getReader();
    if (!reader) fail(400, "A sign-in request is required.");
    const parts = [];
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 12288) {
          await reader.cancel();
          fail(413, "The sign-in request is too large.");
        }
        parts.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    body = new Uint8Array(length);
    let i = 0;
    for (const part of parts) {
      body.set(part, i);
      i += part.length;
    }
  }
  const response = await env.READY_PORTAL.fetch(
    new Request("https://readysetco-op.com" + url.pathname, {
      method: request.method,
      headers: asset ? undefined : upstreamHeaders(request, { mutation }),
      body,
    }),
  );
  const result = new Response(response.body, response);
  result.headers.set(
    "Cache-Control",
    asset ? "public, max-age=3600" : "no-store",
  );
  result.headers.set("Referrer-Policy", "same-origin");
  result.headers.delete("Access-Control-Allow-Origin");
  return result;
}
export async function identityFor(request, env) {
  if (!env.READY_PORTAL?.fetch)
    fail(503, "Ready SETCO sign-in is not connected.");
  const response = await env.READY_PORTAL.fetch(
    new Request("https://readysetco-op.com/api/auth/session", {
      headers: upstreamHeaders(request),
    }),
  );
  if (!response.ok) fail(503, "Account permissions could not be checked.");
  const data = await response.json(),
    identity = data.identity;
  if (
    !data.authenticated ||
    !identity ||
    identity.status !== "active" ||
    typeof identity.accountId !== "string" ||
    !identity.accountId ||
    typeof identity.username !== "string"
  )
    fail(401, "Sign in with your Ready SETCO account.");
  return {
    accountId: identity.accountId,
    username: identity.username,
    displayName: identity.displayName || identity.username,
    webmaster: identity.webmaster === true,
  };
}
export async function rememberIdentity(db, identity) {
  await db
    .prepare(
      "INSERT INTO studio_accounts(account_id,username,display_name,last_seen) VALUES(?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET username=excluded.username,display_name=excluded.display_name,last_seen=excluded.last_seen",
    )
    .bind(
      identity.accountId,
      identity.username,
      identity.displayName,
      new Date().toISOString(),
    )
    .run();
}
export async function permissionsFor(db, row, identity) {
  const grants = (
    await db
      .prepare(
        "SELECT role,screen_ids_json FROM studio_grants WHERE studio_id=? AND account_id=?",
      )
      .bind(row.id, identity.accountId)
      .all()
  ).results;
  const owner = row.owner_account_id === identity.accountId,
    admin = identity.webmaster,
    editor = grants.some((g) => g.role === "editor"),
    moderator = grants.some((g) => g.role === "moderator"),
    host = grants.find((g) => g.role === "host");
  const authors = JSON.parse(row.draft_authors_json || "[]");
  return {
    read: admin || owner || editor || moderator || Boolean(host),
    edit: admin || owner || editor,
    submit: admin || owner || editor,
    review: admin || moderator,
    canApprove:
      (admin || moderator) &&
      !authors.includes(identity.accountId) &&
      row.submitted_by !== identity.accountId,
    manageTeam: admin || owner,
    grantModerators: admin,
    manageScreens: admin || owner || Boolean(host),
    withdraw: admin || owner || moderator,
    owner,
    admin,
    hostScreenIds: host ? JSON.parse(host.screen_ids_json) : [],
    hostOnly: !admin && !owner && !editor && !moderator && Boolean(host),
  };
}
export function requirePermission(permissions, action) {
  if (!permissions[action])
    fail(403, "Your account does not have permission for this action.");
}
export async function eventRecord(env, row, identity, action, details = {}) {
  const value = {
    schema: "snn-audit.v1",
    id: crypto.randomUUID(),
    studioId: row.id,
    seq: row.audit_seq + 1,
    previousHash: row.audit_head,
    actorId: identity.accountId,
    action,
    at: new Date().toISOString(),
    details,
  };
  const payload = JSON.stringify(value),
    hash = await sha256(payload);
  return { ...(await sign(env, payload)), hash, value };
}
export function auditInsert(db, row, event) {
  return db
    .prepare(
      "INSERT INTO studio_audit(id,studio_id,seq,previous_hash,entry_hash,payload_json,signature,key_id,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM studios WHERE id=? AND version=? AND audit_head=?)",
    )
    .bind(
      event.value.id,
      row.id,
      event.value.seq,
      row.audit_head,
      event.hash,
      event.payload,
      event.signature,
      event.keyId,
      event.value.at,
      row.id,
      row.version,
      row.audit_head,
    );
}
export async function mutate(
  db,
  row,
  event,
  { sql = "", values = [], extra = [], before = [] } = {},
) {
  const query = `UPDATE studios SET version=version+1,audit_head=?,audit_seq=?,updated_at=?${sql ? "," + sql : ""} WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM studio_audit WHERE id=?) RETURNING *`;
  try {
    const result = await db.batch([
      ...before,
      auditInsert(db, row, event),
      db
        .prepare(query)
        .bind(
          event.hash,
          event.value.seq,
          event.value.at,
          ...values,
          row.id,
          row.version,
          event.value.id,
        ),
      db
        .prepare("INSERT INTO studio_mutation_guard(id) VALUES(?)")
        .bind(event.value.id),
      ...extra,
      db
        .prepare("DELETE FROM studio_mutation_guard WHERE id=?")
        .bind(event.value.id),
    ]);
    if (!result[before.length + 1].meta.changes)
      fail(409, "This workspace changed. Reload it before continuing.");
    return {
      version: row.version + 1,
      event,
      row: result[before.length + 1].results[0],
    };
  } catch (e) {
    if (e.status) throw e;
    if (
      /Audit (chain|sequence) mismatch|Workspace changed|UNIQUE constraint/.test(
        e.message,
      )
    )
      fail(409, "This workspace changed. Reload it before continuing.");
    throw e;
  }
}
