import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import worker from "../worker/index.js";
import { createWorkspace } from "../public/studio-model.js";
import { TRUSTED_KEYS, SIGNING_KEY_ID } from "../public/studio-trust.js";
import {
  verifyEnvelope,
  verifyAudit,
  verifiedBlob,
} from "../public/studio-integrity.js";
import { createSqliteD1 } from "./helpers/sqlite-d1.mjs";
if (!crypto.subtle.timingSafeEqual)
  crypto.subtle.timingSafeEqual = (a, b) =>
    timingSafeEqual(new Uint8Array(a), new Uint8Array(b));
const BASE = "https://snn.example";
const accounts = {
  owner: {
    accountId: "11111111-1111-4111-8111-111111111111",
    username: "venue.owner",
    displayName: "Venue owner",
  },
  moderator: {
    accountId: "22222222-2222-4222-8222-222222222222",
    username: "network.moderator",
    displayName: "Moderator",
  },
  host: {
    accountId: "33333333-3333-4333-8333-333333333333",
    username: "venue.host",
    displayName: "Host",
  },
  outsider: {
    accountId: "44444444-4444-4444-8444-444444444444",
    username: "other.member",
    displayName: "Other member",
  },
  admin: {
    accountId: "55555555-5555-4555-8555-555555555555",
    username: "webmaster",
    displayName: "Webmaster",
    webmaster: true,
  },
};
async function fixture(t) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const path of ["0001_studio.sql", "0002_moderation.sql"])
    sqlite.exec(
      await readFile(new URL("../migrations/" + path, import.meta.url), "utf8"),
    );
  t.after(() => sqlite.close());
  const keys = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  TRUSTED_KEYS[SIGNING_KEY_ID] = await crypto.subtle.exportKey(
    "jwk",
    keys.publicKey,
  );
  const env = {
    STUDIO_DB: createSqliteD1(sqlite),
    SNN_SIGNING_KEY: JSON.stringify(
      await crypto.subtle.exportKey("jwk", keys.privateKey),
    ),
    ASSETS: { fetch: () => new Response("asset") },
    READY_PORTAL: {
      async fetch(request) {
        const cookie = request.headers.get("Cookie") || "",
          name = /__Host-ready_session=([a-z]+)/.exec(cookie)?.[1];
        const who = accounts[name];
        return Response.json({
          authenticated: Boolean(who),
          identity: who ? { ...who, status: "active" } : null,
        });
      },
    },
  };
  async function call(actor, path, body, { origin = BASE, headers = {} } = {}) {
    const request = new Request(BASE + path, {
      method: body !== undefined ? "POST" : "GET",
      headers: {
        Origin: origin,
        ...(actor ? { Cookie: "__Host-ready_session=" + actor } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const response = await worker.fetch(request, env);
    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { status: response.status, data };
  }
  for (const who of Object.keys(accounts))
    assert.equal((await call(who, "/api/studio/session")).status, 200);
  async function create(w = createWorkspace(), actor = "owner") {
    w.scenes.forEach((s) => (s.permissions = true));
    const r = await call(actor, "/api/studio", { workspace: w });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return { id: r.data.id, version: r.data.version, workspace: w };
  }
  async function grant(project, who, role, screenIds = []) {
    const current = await call("admin", "/api/studio/" + project.id);
    const r = await call("admin", `/api/studio/${project.id}/team`, {
      version: current.data.version,
      accountId: accounts[who].accountId,
      role,
      screenIds,
      remove: false,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    project.version = r.data.version;
  }
  async function submit(project) {
    const r = await call("owner", `/api/studio/${project.id}/review`, {
      version: project.version,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    project.version = r.data.version;
    project.submissionHash = r.data.submissionHash;
    return r;
  }
  async function approve(project) {
    const r = await call("moderator", `/api/studio/${project.id}/approve`, {
      version: project.version,
      submissionHash: project.submissionHash,
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    project.version = r.data.version;
    return r;
  }
  return { sqlite, env, call, create, grant, submit, approve };
}
test("anonymous users and copied legacy bearer links cannot create, edit or approve", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  for (const [path, body] of [
    ["/api/studio", { workspace: createWorkspace() }],
    [
      `/api/studio/${p.id}/approve`,
      { version: p.version, reviewer: "Webmaster" },
    ],
    [
      `/api/studio/${p.id}/save`,
      { version: p.version, workspace: p.workspace },
    ],
  ])
    assert.equal(
      (
        await f.call(null, path, body, {
          headers: {
            Authorization: "Bearer " + "a".repeat(64),
            "X-Role": "webmaster",
          },
        })
      ).status,
      401,
    );
  assert.equal((await f.call("outsider", "/api/studio/" + p.id)).status, 403);
  assert.equal(
    (
      await f.call("outsider", `/api/studio/${p.id}/save`, {
        version: p.version,
        workspace: p.workspace,
      })
    ).status,
    403,
  );
});
test("authors cannot appoint moderators or approve their own content, including the webmaster", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  let r = await f.call("owner", `/api/studio/${p.id}/team`, {
    version: p.version,
    accountId: accounts.owner.accountId,
    role: "moderator",
    screenIds: [],
    remove: false,
  });
  assert.equal(r.status, 403);
  await f.grant(p, "owner", "moderator");
  await f.submit(p);
  r = await f.call("owner", `/api/studio/${p.id}/approve`, {
    version: p.version,
    submissionHash: p.submissionHash,
  });
  assert.equal(r.status, 403);
  const admin = await f.create(createWorkspace(), "admin");
  const submitted = await f.call("admin", `/api/studio/${admin.id}/review`, {
    version: admin.version,
  });
  assert.equal(submitted.status, 200);
  assert.equal(
    (
      await f.call("admin", `/api/studio/${admin.id}/approve`, {
        version: submitted.data.version,
        submissionHash: submitted.data.submissionHash,
      })
    ).status,
    403,
  );
});
test("moderators see submissions rather than private work in progress and cannot edit them", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  p.workspace.scenes[0].title = "Private work in progress";
  let r = await f.call("owner", `/api/studio/${p.id}/save`, {
    version: p.version,
    workspace: p.workspace,
  });
  p.version = r.data.version;
  await f.grant(p, "moderator", "moderator");
  r = await f.call("moderator", "/api/studio/" + p.id);
  assert.equal(r.data.draft, null);
  assert.equal(
    JSON.stringify(r.data).includes("Private work in progress"),
    false,
  );
  assert.equal(
    (
      await f.call("moderator", `/api/studio/${p.id}/save`, {
        version: p.version,
        workspace: p.workspace,
      })
    ).status,
    403,
  );
  await f.submit(p);
  r = await f.call("moderator", "/api/studio/" + p.id);
  assert.equal(r.data.draft.scenes[0].title, "Private work in progress");
  assert.equal(r.data.permissions.canApprove, true);
});
test("approval is bound to the exact queued revision and server identity", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  await f.grant(p, "moderator", "moderator");
  await f.submit(p);
  assert.equal(
    (
      await f.call("moderator", `/api/studio/${p.id}/approve`, {
        version: p.version,
        submissionHash: "wrong",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await f.call("moderator", `/api/studio/${p.id}/approve`, {
        version: p.version,
        submissionHash: p.submissionHash,
        reviewer: "Someone else",
      })
    ).status,
    400,
  );
  const queued = p.version;
  p.workspace.scenes[0].title = "Corrected after submission";
  const saved = await f.call("owner", `/api/studio/${p.id}/save`, {
    version: p.version,
    workspace: p.workspace,
  });
  p.version = saved.data.version;
  assert.equal(
    (
      await f.call("moderator", `/api/studio/${p.id}/approve`, {
        version: queued,
        submissionHash: p.submissionHash,
      })
    ).status,
    409,
  );
  await f.submit(p);
  await f.approve(p);
  const response = await f.call(null, `/api/studio/${p.id}/screen/main`);
  const approved = await verifyEnvelope(response.data, {
    workspaceId: p.id,
    screenId: "main",
  });
  assert.equal(
    approved.workspace.scenes[0].title,
    "Corrected after submission",
  );
  assert.equal(approved.workspace.reviewedBy, "SNN moderator");
});
test("screen hosts receive no private drafts and can operate only assigned screens", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  await f.grant(p, "moderator", "moderator");
  await f.grant(p, "host", "host", ["main"]);
  const view = await f.call("host", "/api/studio/" + p.id);
  assert.equal(view.data.hostView, true);
  assert.equal(view.data.draft, undefined);
  assert.deepEqual(
    view.data.screens.map((s) => s.id),
    ["main"],
  );
  assert.equal(
    (
      await f.call("host", `/api/studio/${p.id}/approve`, {
        version: p.version,
        submissionHash: "fake",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await f.call("host", `/api/studio/${p.id}/pause/portrait`, {
        version: p.version,
        paused: true,
      })
    ).status,
    403,
  );
  await f.submit(p);
  await f.approve(p);
  let paused = await f.call("host", `/api/studio/${p.id}/pause/main`, {
    version: p.version,
    paused: true,
  });
  assert.equal(paused.status, 200, JSON.stringify(paused.data));
  p.version = paused.data.version;
  const screen = await verifyEnvelope(
    (await f.call(null, `/api/studio/${p.id}/screen/main`)).data,
    { workspaceId: p.id, screenId: "main" },
  );
  assert.equal(screen.workspace.screens[0].paused, true);
  let r = await f.call("owner", `/api/studio/${p.id}/team`, {
    version: p.version,
    accountId: accounts.host.accountId,
    role: "host",
    screenIds: [],
    remove: true,
  });
  p.version = r.data.version;
  assert.equal(r.status, 200);
  assert.equal(
    (
      await f.call("host", `/api/studio/${p.id}/pause/main`, {
        version: p.version,
        paused: false,
      })
    ).status,
    403,
  );
});
test("published packages reject altered text, timing, destinations and wrong screen replay", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  await f.grant(p, "moderator", "moderator");
  await f.submit(p);
  await f.approve(p);
  const envelope = (await f.call(null, `/api/studio/${p.id}/screen/main`)).data;
  for (const mutate of [
    (v) => (v.workspace.scenes[0].title = "Forged"),
    (v) => (v.workspace.scenes[0].publishEnds = "2099-01-01T00:00:00Z"),
    (v) => (v.workspace.scenes[0].screenIds = ["portrait"]),
  ]) {
    const clone = structuredClone(envelope),
      value = JSON.parse(clone.payload);
    mutate(value);
    clone.payload = JSON.stringify(value);
    await assert.rejects(() =>
      verifyEnvelope(clone, { workspaceId: p.id, screenId: "main" }),
    );
  }
  await assert.rejects(() =>
    verifyEnvelope(envelope, { workspaceId: p.id, screenId: "portrait" }),
  );
});
test("draft media stays private, external mutable URLs cannot be submitted, approved uploads are immutable", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  await f.grant(p, "moderator", "moderator");
  const bytes = await readFile(
    new URL("../public/assets/point-lookout.webp", import.meta.url),
  );
  const upload = await worker.fetch(
    new Request(BASE + `/api/studio/${p.id}/media`, {
      method: "POST",
      headers: { Origin: BASE, Cookie: "__Host-ready_session=owner" },
      body: bytes,
    }),
    f.env,
  );
  const data = await upload.json();
  assert.equal(upload.status, 201, JSON.stringify(data));
  p.version = data.version;
  assert.equal(
    (await worker.fetch(new Request(BASE + data.url), f.env)).status,
    401,
  );
  assert.equal(
    (
      await worker.fetch(
        new Request(BASE + data.url, {
          headers: { Cookie: "__Host-ready_session=moderator" },
        }),
        f.env,
      )
    ).status,
    403,
  );
  p.workspace.scenes[0].media.url = "https://example.com/mutable.jpg";
  let r = await f.call("owner", `/api/studio/${p.id}/save`, {
    version: p.version,
    workspace: p.workspace,
  });
  p.version = r.data.version;
  assert.equal(
    (
      await f.call("owner", `/api/studio/${p.id}/review`, {
        version: p.version,
      })
    ).status,
    400,
  );
  p.workspace.scenes[0].media.url = data.url;
  r = await f.call("owner", `/api/studio/${p.id}/save`, {
    version: p.version,
    workspace: p.workspace,
  });
  p.version = r.data.version;
  await f.submit(p);
  assert.equal(
    (
      await worker.fetch(
        new Request(BASE + data.url, {
          headers: { Cookie: "__Host-ready_session=moderator" },
        }),
        f.env,
      )
    ).status,
    200,
  );
  await f.approve(p);
  assert.equal(
    (await worker.fetch(new Request(BASE + data.url), f.env)).status,
    200,
  );
  assert.throws(
    () => f.sqlite.exec("UPDATE studio_media_chunks SET data=x'01'"),
    /immutable/,
  );
});
test("audit history and approved revisions cannot be rewritten or deleted through normal SQL", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  await f.grant(p, "moderator", "moderator");
  await f.submit(p);
  await f.approve(p);
  const audit = (await f.call("owner", `/api/studio/${p.id}/audit`)).data;
  assert.equal(await verifyAudit(audit.entries), true);
  assert.equal(audit.entries.at(-1).hash, audit.head);
  assert.throws(
    () => f.sqlite.exec("UPDATE studio_audit SET payload_json='{}'"),
    /immutable/,
  );
  assert.throws(() => f.sqlite.exec("DELETE FROM studio_audit"), /immutable/);
  assert.throws(
    () => f.sqlite.exec("DELETE FROM studio_revisions"),
    /immutable/,
  );
  const altered = structuredClone(audit.entries);
  altered[0].payload = altered[0].payload.replace(
    "workspace_created",
    "publication_approved",
  );
  assert.equal(await verifyAudit(altered), false);
  f.sqlite.exec("DROP TRIGGER studio_revision_no_update");
  f.sqlite.exec("UPDATE studio_revisions SET payload_json='{}'");
  assert.equal(
    (await f.call(null, `/api/studio/${p.id}/screen/main`)).status,
    422,
  );
});
test("the media verifier refuses changed bytes even at the same approved URL", async (t) => {
  const bytes = new TextEncoder().encode("approved image"),
    sha = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (x) => x.toString(16).padStart(2, "0"),
    ).join("");
  const fetchOriginal = globalThis.fetch;
  t.after(() => (globalThis.fetch = fetchOriginal));
  globalThis.fetch = async () => new Response(bytes);
  assert.equal(
    (
      await verifiedBlob("/media/example", {
        sha256: sha,
        bytes: bytes.length,
        mime: "image/webp",
      })
    ).size,
    bytes.length,
  );
  globalThis.fetch = async () =>
    new Response(new TextEncoder().encode("modified image"));
  await assert.rejects(() =>
    verifiedBlob("/media/example", {
      sha256: sha,
      bytes: bytes.length,
      mime: "image/webp",
    }),
  );
});
test("parallel edits produce one accepted version and one conflict without false audit entries", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  const a = structuredClone(p.workspace),
    b = structuredClone(p.workspace);
  a.name = "First edit";
  b.name = "Second edit";
  const results = await Promise.all([
    f.call("owner", `/api/studio/${p.id}/save`, {
      version: p.version,
      workspace: a,
    }),
    f.call("owner", `/api/studio/${p.id}/save`, {
      version: p.version,
      workspace: b,
    }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const audit = (await f.call("owner", `/api/studio/${p.id}/audit`)).data;
  assert.equal(audit.entries.length, 2);
  assert.equal(await verifyAudit(audit.entries), true);
});
test("access checks ignore forged actor fields and reject cross-origin requests", async (t) => {
  const f = await fixture(t),
    p = await f.create();
  assert.equal(
    (
      await f.call("owner", `/api/studio/${p.id}/save`, {
        version: p.version,
        workspace: p.workspace,
        webmaster: true,
        actorId: accounts.admin.accountId,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await f.call(
        "owner",
        `/api/studio/${p.id}/save`,
        { version: p.version, workspace: p.workspace },
        { origin: "https://other.example" },
      )
    ).status,
    403,
  );
  const bad = structuredClone(p.workspace);
  bad.approved = true;
  assert.equal(
    (
      await f.call("owner", `/api/studio/${p.id}/save`, {
        version: p.version,
        workspace: bad,
      })
    ).status,
    400,
  );
});

test('legacy prototype links can recover a draft but cannot retain publishing authority',async t=>{const f=await fixture(t);const id=crypto.randomUUID(),token='a'.repeat(64),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join(''),w=createWorkspace(),now=new Date().toISOString();f.sqlite.prepare('INSERT INTO studios(id,token_hash,draft,status,created_at,updated_at,creator_hash,legacy_approved) VALUES(?,?,?,?,?,?,?,?)').run(id,hash,JSON.stringify(w),'legacy',now,now,'legacy-test',JSON.stringify(w));assert.equal((await f.call(null,`/api/studio/${id}/claim`,{legacyToken:token})).status,401);assert.equal((await f.call('owner',`/api/studio/${id}/claim`,{legacyToken:'b'.repeat(64)})).status,403);const recovered=await f.call('owner',`/api/studio/${id}/claim`,{legacyToken:token});assert.equal(recovered.status,200);assert.equal(recovered.data.permissions.owner,true);assert.equal((await f.call('owner','/api/studio/'+id)).data.draft.name,w.name);assert.equal((await f.call('outsider','/api/studio/'+id,undefined,{headers:{Authorization:'Bearer '+token}})).status,403);assert.ok(f.sqlite.prepare('SELECT legacy_approved FROM studios WHERE id=?').get(id).legacy_approved);});
