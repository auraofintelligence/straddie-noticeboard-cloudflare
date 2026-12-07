import { validateWorkspace } from "../public/studio-model.js";
import { sha256, verifyDocument } from "../public/studio-integrity.js";
import { ASSET_DIGESTS } from "./asset-manifest.js";
import {
  fail,
  noExtra,
  sign,
  identityFor,
  rememberIdentity,
  permissionsFor,
  requirePermission,
  eventRecord,
  mutate,
} from "./moderation.js";
import { json, payload, bounded, sameOrigin } from "./io.js";
import { mediaMime } from "./media.js";
const MAX_MEDIA = 8 * 1024 * 1024,
  CHUNK = 256 * 1024;
function checked(w, publishing = false) {
  try {
    return validateWorkspace(w, { publishing });
  } catch (e) {
    fail(400, e.message);
  }
}
function requireVersion(body, row) {
  if (body.version !== row.version)
    fail(409, "This workspace changed. Reload before continuing.");
}
async function getRow(db, id) {
  const row = await db
    .prepare("SELECT * FROM studios WHERE id=?")
    .bind(id)
    .first();
  if (!row) fail(404, "Workspace not found.");
  return row;
}
function mediaReferences(workspace) {
  return [
    ...new Set(
      workspace.scenes.flatMap((s) => [s.media.url, s.logo]).filter(Boolean),
    ),
  ];
}
async function mediaDigests(db, workspace, id) {
  const assets = {};
  for (const url of mediaReferences(workspace)) {
    if (ASSET_DIGESTS[url]) {
      assets[url] = ASSET_DIGESTS[url];
      continue;
    }
    const match = /^\/media\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(url);
    if (!match)
      fail(
        400,
        "Upload images, logos and videos before review. A public media URL can change without approval.",
      );
    const media = await db
      .prepare("SELECT * FROM studio_media WHERE studio_id=? AND id=?")
      .bind(match[1], match[2])
      .first();
    if (!media || (!media.is_public && media.studio_id !== id))
      fail(
        403,
        "This slide includes media that is not available to this workspace.",
      );
    let hash = media.sha256;
    if (!hash) {
      const bytes = new Uint8Array(media.size);
      for (let i = 0; i < media.size; i += CHUNK) {
        const row = await db
          .prepare(
            "SELECT data FROM studio_media_chunks WHERE media_id=? AND chunk_index=?",
          )
          .bind(media.id, i / CHUNK)
          .first();
        if (!row) fail(409, "This media file is incomplete. Upload it again.");
        bytes.set(new Uint8Array(row.data), i);
      }
      hash = await sha256(bytes);
      await db
        .prepare(
          "UPDATE studio_media SET sha256=? WHERE id=? AND sha256 IS NULL",
        )
        .bind(hash, media.id)
        .run();
    }
    assets[url] = { sha256: hash, bytes: media.size, mime: media.mime };
  }
  if (
    Object.values(assets).reduce((sum, a) => sum + a.bytes, 0) >
    32 * 1024 * 1024
  )
    fail(413, "Keep the approved media package under 32 MB.");
  return assets;
}
async function commit(
  db,
  env,
  row,
  identity,
  action,
  { sql = "", values = [], details = {}, extra = [], before = [] } = {},
) {
  const event = await eventRecord(env, row, identity, action, details);
  const result = await mutate(db, row, event, { sql, values, extra, before });
  return result;
}
function state(row) {
  return {
    version: row.version,
    publishedVersion: row.published_version,
    status: row.status,
    submissionHash: row.submitted_hash || "",
    history: [],
  };
}
async function responseState(db, row, identity) {
  return {
    ...state(row),
    permissions: await permissionsFor(db, row, identity),
  };
}
async function publicScreen(db, env, row, target) {
  let release = null;
  if (row.owner_account_id && row.published_version) {
    const saved = await db
      .prepare(
        "SELECT payload_json,signature,key_id FROM studio_revisions WHERE studio_id=? AND version=? AND kind IN ('approved','withdrawn')",
      )
      .bind(row.id, row.published_version)
      .first();
    if (saved) {
      try {
        release = await verifyDocument({
          payload: saved.payload_json,
          signature: saved.signature,
          keyId: saved.key_id,
        });
      } catch {
        fail(422, "The publication signature could not be verified.");
      }
      if (
        release.studioId !== row.id ||
        release.version !== row.published_version
      )
        fail(422, "This publication does not match its approval.");
    }
  }
  let workspace = null,
    assets = {};
  if (release?.workspace) {
    const screen = release.workspace.screens.find((s) => s.id === target);
    if (!screen) fail(404, "This screen is not in the approved workspace.");
    const control = await db
      .prepare(
        "SELECT paused FROM studio_screen_controls WHERE studio_id=? AND screen_id=?",
      )
      .bind(row.id, target)
      .first();
    const scenes = release.workspace.scenes.filter(
      (s) =>
        s.screenIds.includes(target) &&
        (!s.publishStarts || Date.parse(s.publishStarts) <= Date.now()) &&
        Date.now() < Date.parse(s.publishEnds),
    );
    workspace = {
      name: release.workspace.name,
      reviewedBy: "SNN moderator",
      reviewedAt: release.reviewedAt,
      screens: [
        {
          ...screen,
          paused: control ? Boolean(control.paused) : screen.paused,
        },
      ],
      scenes,
    };
    for (const path of mediaReferences(workspace))
      assets[path] = release.assets[path];
  }
  const value = {
    schema: "snn-display.v2",
    studioId: row.id,
    screenId: target,
    version: row.published_version,
    approvalId: release?.approvalId || null,
    contentHash: release?.contentHash || null,
    workspace,
    assets,
    issuedAt: new Date().toISOString(),
    demo: true,
  };
  return json(await sign(env, JSON.stringify(value)));
}
export async function studioApi(request, env, url) {
  if (!env.STUDIO_DB) fail(503, "The studio database is not connected.");
  const db = env.STUDIO_DB.withSession
    ? env.STUDIO_DB.withSession("first-primary")
    : env.STUDIO_DB;
  env = { ...env, STUDIO_DB: db };
  const path = url.pathname,
    method = request.method;
  const match =
    /^\/api\/studio\/([a-f0-9-]{36})(?:\/(screen|seen|media|save|review|approve|reject|withdraw|claim|team|audit|pause)(?:\/([a-zA-Z0-9-]{1,60}))?)?$/.exec(
      path,
    );
  if (match && match[2] === "screen" && method === "GET")
    return publicScreen(db, env, await getRow(db, match[1]), match[3]);
  if (match && match[2] === "seen" && method === "POST") {
    sameOrigin(request, url);
    const row = await getRow(db, match[1]),
      body = await payload(request);
    noExtra(body, ["version", "sceneId"]);
    if (
      !row.owner_account_id ||
      body.version !== row.published_version ||
      !Number.isInteger(body.version) ||
      typeof body.sceneId !== "string" ||
      body.sceneId.length > 60
    )
      fail(400, "Check the player version.");
    const release = await db
      .prepare(
        "SELECT payload_json FROM studio_revisions WHERE studio_id=? AND version=? AND kind='approved'",
      )
      .bind(row.id, row.published_version)
      .first();
    const approved = release
      ? JSON.parse(release.payload_json).workspace
      : null;
    if (
      !approved?.screens.some((s) => s.id === match[3]) ||
      !approved.scenes.some(
        (s) => s.id === body.sceneId && s.screenIds.includes(match[3]),
      )
    )
      fail(400, "This report does not match an approved slide.");
    await db
      .prepare(
        "INSERT INTO studio_seen(studio_id,screen_id,version,scene_id,seen_at) VALUES(?,?,?,?,?) ON CONFLICT(studio_id,screen_id) DO UPDATE SET version=excluded.version,scene_id=excluded.scene_id,seen_at=excluded.seen_at WHERE studio_seen.seen_at<?",
      )
      .bind(
        row.id,
        match[3],
        body.version,
        body.sceneId,
        new Date().toISOString(),
        new Date(Date.now() - 45000).toISOString(),
      )
      .run();
    return json({ ok: true });
  }
  const identity = await identityFor(request, env);
  if (path === "/api/studio/session" && method === "GET") {
    await rememberIdentity(db, identity);
    return json({ authenticated: true, identity });
  }
  if (
    (path === "/api/studio" || path === "/api/studio/queue") &&
    method === "GET"
  ) {
    const rows = (
      await db
        .prepare(
          "SELECT DISTINCT s.* FROM studios s LEFT JOIN studio_grants g ON g.studio_id=s.id WHERE (?=1 OR s.owner_account_id=? OR g.account_id=?) ORDER BY s.updated_at DESC LIMIT 100",
        )
        .bind(
          Number(identity.webmaster),
          identity.accountId,
          identity.accountId,
        )
        .all()
    ).results;
    const items = [];
    for (const row of rows) {
      const permissions = await permissionsFor(db, row, identity);
      if (
        path.endsWith("/queue") &&
        (row.status !== "review" || !permissions.review)
      )
        continue;
      items.push({
        id: row.id,
        name: JSON.parse(row.draft).name,
        status: row.status,
        version: row.version,
        publishedVersion: row.published_version,
        permissions,
        updatedAt: row.updated_at,
      });
    }
    return json({ workspaces: items });
  }
  if (path === "/api/studio" && method === "POST") {
    sameOrigin(request, url);
    const body = await payload(request);
    noExtra(body, ["workspace"]);
    const workspace = checked(body.workspace);
    await rememberIdentity(db, identity);
    const limit = await db
      .prepare(
        "SELECT COUNT(*) AS total FROM studios WHERE owner_account_id=? AND created_at>=?",
      )
      .bind(identity.accountId, new Date(Date.now() - 86400000).toISOString())
      .first();
    if (limit.total >= 10)
      fail(
        429,
        "Use one of your existing workspaces. The daily creation limit has been reached.",
      );
    const id = crypto.randomUUID(),
      now = new Date().toISOString(),
      row = { id, version: 0, audit_seq: 0, audit_head: "" };
    const result = await commit(db, env, row, identity, "workspace_created", {
      before: [
        db
          .prepare(
            "INSERT INTO studios(id,token_hash,draft,version,owner_account_id,draft_authors_json,created_at,updated_at,creator_hash) VALUES(?,?,?,0,?,?,?,?,?)",
          )
          .bind(
            id,
            "account-only",
            JSON.stringify(workspace),
            identity.accountId,
            JSON.stringify([identity.accountId]),
            now,
            now,
            await sha256(identity.accountId),
          ),
      ],
    });
    return json(
      { id, ...(await responseState(db, result.row, identity)) },
      201,
    );
  }
  if (!match) fail(404, "Studio route not found.");
  const [, id, action, target] = match,
    row = await getRow(db, id);
  if (action === "claim" && method === "POST") {
    sameOrigin(request, url);
    const body = await payload(request);
    noExtra(body, ["legacyToken", "version"]);
    if (body.version !== undefined) requireVersion(body, row);
    if (row.owner_account_id)
      fail(409, "This workspace already belongs to an account.");
    if (!identity.webmaster) {
      if (
        typeof body.legacyToken !== "string" ||
        !/^[a-f0-9]{64}$/.test(body.legacyToken) ||
        !/^[a-f0-9]{64}$/.test(row.token_hash)
      )
        fail(403, "Use the original private link to claim this draft.");
      const a = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(body.legacyToken),
        ),
        b = Uint8Array.from(row.token_hash.match(/../g), (x) =>
          parseInt(x, 16),
        );
      if (!crypto.subtle.timingSafeEqual(a, b))
        fail(403, "The original private link could not be verified.");
    }
    await rememberIdentity(db, identity);
    const r = await commit(db, env, row, identity, "legacy_draft_claimed", {
      sql: "owner_account_id=?,token_hash='account-only',status='draft',approved=NULL,draft_authors_json=?",
      values: [identity.accountId, JSON.stringify([identity.accountId])],
    });
    return json(await responseState(db, r.row, identity));
  }
  const permissions = await permissionsFor(db, row, identity);
  requirePermission(permissions, "read");
  if (!action && method === "GET") {
    const reports = (
      await db
        .prepare(
          "SELECT screen_id,version,scene_id,seen_at FROM studio_seen WHERE studio_id=?",
        )
        .bind(id)
        .all()
    ).results;
    if (permissions.hostOnly) {
      const approved = row.approved ? JSON.parse(row.approved) : null;
      const screens = (
        approved?.screens || JSON.parse(row.draft).screens
      ).filter((s) => permissions.hostScreenIds.includes(s.id));
      return json({
        id,
        name: JSON.parse(row.draft).name,
        hostView: true,
        screens,
        seen: reports.filter((r) =>
          permissions.hostScreenIds.includes(r.screen_id),
        ),
        ...(await responseState(db, row, identity)),
      });
    }
    if (permissions.review && !permissions.edit) {
      const submitted =
        row.status === "review" && row.submission_json
          ? JSON.parse(row.submission_json).workspace
          : null;
      const previous = row.approved ? JSON.parse(row.approved) : null;
      const reviewDraft = submitted || previous;
      return json({
        id,
        name: JSON.parse(row.draft).name,
        reviewOnly: true,
        noPendingReview: !submitted,
        draft: reviewDraft
          ? {
              name: reviewDraft.name,
              screens: reviewDraft.screens,
              scenes: reviewDraft.scenes,
            }
          : null,
        seen: reports,
        ...(await responseState(db, row, identity)),
      });
    }
    return json({
      id,
      draft: JSON.parse(row.draft),
      seen: reports,
      legacy: !row.owner_account_id,
      ...(await responseState(db, row, identity)),
    });
  }
  if (action === "audit" && method === "GET") {
    if (permissions.hostOnly)
      fail(403, "Audit review is restricted to the publishing team.");
    const rows = (
      await db
        .prepare(
          "SELECT payload_json,entry_hash,signature,key_id FROM studio_audit WHERE studio_id=? ORDER BY seq LIMIT 5000",
        )
        .bind(id)
        .all()
    ).results;
    return json({
      entries: rows.map((r) => ({
        payload: r.payload_json,
        hash: r.entry_hash,
        signature: r.signature,
        keyId: r.key_id,
      })),
      head: row.audit_head,
      seq: row.audit_seq,
      complete: rows.length === row.audit_seq,
    });
  }
  if (action === "team" && method === "GET") {
    requirePermission(permissions, "manageTeam");
    const team = (
      await db
        .prepare(
          "SELECT g.account_id,g.role,g.screen_ids_json,a.username,a.display_name FROM studio_grants g JOIN studio_accounts a ON a.account_id=g.account_id WHERE studio_id=?",
        )
        .bind(id)
        .all()
    ).results;
    return json({
      members: team.map((r) => ({
        accountId: r.account_id,
        username: r.username,
        displayName: r.display_name,
        role: r.role,
        screenIds: JSON.parse(r.screen_ids_json),
      })),
      ownerId: row.owner_account_id,
    });
  }
  if (method !== "POST") fail(405, "Use a supported studio action.");
  sameOrigin(request, url);
  if (!row.owner_account_id)
    fail(409, "Claim this legacy draft with your account before changing it.");
  if (action === "media") {
    requirePermission(permissions, "edit");
    const bytes = await bounded(request, MAX_MEDIA),
      mime = mediaMime(bytes),
      hash = await sha256(bytes),
      mediaId = crypto.randomUUID();
    const quota = await db
      .prepare(
        "SELECT COALESCE(SUM(size),0) AS bytes,COUNT(*) AS files FROM studio_media WHERE studio_id=?",
      )
      .bind(id)
      .first();
    if (quota.files >= 30 || quota.bytes + bytes.length > 32 * 1024 * 1024)
      fail(413, "The workspace media allowance has been reached.");
    const extra = [
      db
        .prepare(
          "INSERT INTO studio_media(id,studio_id,mime,size,created_at,sha256,is_public) VALUES(?,?,?,?,?,?,0)",
        )
        .bind(mediaId, id, mime, bytes.length, new Date().toISOString(), hash),
    ];
    for (let i = 0; i < bytes.length; i += CHUNK)
      extra.push(
        db
          .prepare(
            "INSERT INTO studio_media_chunks(media_id,chunk_index,data) VALUES(?,?,?)",
          )
          .bind(mediaId, i / CHUNK, bytes.slice(i, i + CHUNK).buffer),
      );
    const r = await commit(db, env, row, identity, "media_uploaded", {
      extra,
      details: { mediaId, sha256: hash, bytes: bytes.length },
    });
    return json(
      {
        url: `/media/${id}/${mediaId}`,
        type: mime.startsWith("video/") ? "video" : "image",
        ...(await responseState(db, r.row, identity)),
      },
      201,
    );
  }
  const body = await payload(request);
  requireVersion(body, row);
  if (action === "save") {
    requirePermission(permissions, "edit");
    noExtra(body, ["workspace", "version"]);
    const draft = checked(body.workspace);
    const authors = new Set(
      ["approved", "withdrawn", "returned"].includes(row.status)
        ? []
        : JSON.parse(row.draft_authors_json),
    );
    authors.add(identity.accountId);
    const r = await commit(db, env, row, identity, "draft_saved", {
      sql: "draft=?,status='draft',draft_authors_json=?,submitted_by=NULL,submitted_hash=NULL,submission_json=NULL",
      values: [JSON.stringify(draft), JSON.stringify([...authors])],
      details: { draftHash: await sha256(JSON.stringify(draft)) },
    });
    return json(await responseState(db, r.row, identity));
  }
  if (action === "review") {
    requirePermission(permissions, "submit");
    noExtra(body, ["version"]);
    const workspace = checked(JSON.parse(row.draft), true),
      assets = await mediaDigests(db, workspace, id),
      frozen = JSON.stringify({ workspace, assets }),
      hash = await sha256(frozen);
    const authors = new Set(JSON.parse(row.draft_authors_json));
    authors.add(identity.accountId);
    const r = await commit(db, env, row, identity, "submitted_for_review", {
      sql: "status='review',submitted_by=?,submitted_hash=?,submission_json=?,draft_authors_json=?",
      values: [identity.accountId, hash, frozen, JSON.stringify([...authors])],
      details: { submissionHash: hash },
    });
    return json(await responseState(db, r.row, identity));
  }
  if (action === "approve") {
    requirePermission(permissions, "review");
    noExtra(body, ["version", "submissionHash"]);
    if (!permissions.canApprove)
      fail(
        403,
        "A different authorised moderator must approve content you authored or submitted.",
      );
    if (
      row.status !== "review" ||
      !row.submission_json ||
      body.submissionHash !== row.submitted_hash ||
      (await sha256(row.submission_json)) !== row.submitted_hash
    )
      fail(409, "Review the current submitted revision before approving.");
    const frozen = JSON.parse(row.submission_json);
    checked(frozen.workspace, true);
    const reviewedAt = new Date().toISOString(),
      approvalId = crypto.randomUUID(),
      published = row.published_version + 1;
    const release = {
      schema: "snn-release.v2",
      studioId: id,
      version: published,
      approvalId,
      contentHash: row.submitted_hash,
      reviewedAt,
      workspace: frozen.workspace,
      assets: frozen.assets,
    };
    const signed = await sign(env, JSON.stringify(release));
    const extra = [
      db
        .prepare(
          "INSERT INTO studio_revisions(id,studio_id,version,kind,payload_json,content_hash,signature,key_id,actor_id,created_at) VALUES(?,?,?,'approved',?,?,?,?,?,?)",
        )
        .bind(
          approvalId,
          id,
          published,
          signed.payload,
          row.submitted_hash,
          signed.signature,
          signed.keyId,
          identity.accountId,
          reviewedAt,
        ),
    ];
    for (const path of Object.keys(frozen.assets)) {
      const match = /^\/media\/([a-f0-9-]+)\/([a-f0-9-]+)$/.exec(path);
      if (match)
        extra.push(
          db
            .prepare(
              "UPDATE studio_media SET is_public=1 WHERE id=? AND studio_id=?",
            )
            .bind(match[2], match[1]),
        );
    }
    const r = await commit(db, env, row, identity, "publication_approved", {
      sql: "approved=?,status='approved',published_version=?",
      values: [
        JSON.stringify({
          ...frozen.workspace,
          reviewedBy: "SNN moderator",
          reviewedAt,
        }),
        published,
      ],
      extra,
      details: {
        submissionHash: row.submitted_hash,
        approvalId,
        publishedVersion: published,
      },
    });
    return json(await responseState(db, r.row, identity));
  }
  if (action === "reject") {
    requirePermission(permissions, "review");
    noExtra(body, ["version", "note"]);
    if (
      row.status !== "review" ||
      typeof body.note !== "string" ||
      !body.note.trim() ||
      body.note.length > 600
    )
      fail(400, "Add a short reason to return this submitted draft.");
    const r = await commit(db, env, row, identity, "returned_for_changes", {
      sql: "status='returned',submitted_by=NULL,submitted_hash=NULL,submission_json=NULL",
      details: { note: body.note.trim(), submissionHash: row.submitted_hash },
    });
    return json(await responseState(db, r.row, identity));
  }
  if (action === "withdraw") {
    requirePermission(permissions, "withdraw");
    noExtra(body, ["version"]);
    const published = row.published_version + 1,
      revisionId = crypto.randomUUID(),
      at = new Date().toISOString(),
      release = {
        schema: "snn-release.v2",
        studioId: id,
        version: published,
        approvalId: revisionId,
        contentHash: null,
        reviewedAt: at,
        workspace: null,
        assets: {},
      };
    const signed = await sign(env, JSON.stringify(release));
    const r = await commit(db, env, row, identity, "publication_withdrawn", {
      sql: "approved=NULL,status='withdrawn',published_version=?",
      values: [published],
      extra: [
        db
          .prepare(
            "INSERT INTO studio_revisions(id,studio_id,version,kind,payload_json,content_hash,signature,key_id,actor_id,created_at) VALUES(?,?,?,'withdrawn',?,'',?,?,?,?)",
          )
          .bind(
            revisionId,
            id,
            published,
            signed.payload,
            signed.signature,
            signed.keyId,
            identity.accountId,
            at,
          ),
      ],
      details: { publishedVersion: published },
    });
    return json(await responseState(db, r.row, identity));
  }
  if (action === "team") {
    requirePermission(permissions, "manageTeam");
    noExtra(body, ["version", "accountId", "role", "screenIds", "remove"]);
    if (
      !["editor", "moderator", "host"].includes(body.role) ||
      typeof body.accountId !== "string" ||
      body.accountId.length > 100 ||
      typeof body.remove !== "boolean"
    )
      fail(400, "Choose an account, role and access action.");
    if (body.role === "moderator" && !identity.webmaster)
      fail(403, "Only the webmaster can appoint or remove moderators.");
    const account = await db
      .prepare("SELECT account_id FROM studio_accounts WHERE account_id=?")
      .bind(body.accountId)
      .first();
    if (!account)
      fail(
        404,
        "Ask this person to sign in to the screen studio once, then add their username.",
      );
    const screenIds = body.screenIds || [];
    const screens = JSON.parse(row.draft).screens;
    if (
      !Array.isArray(screenIds) ||
      !screenIds.every((s) => screens.some((x) => x.id === s)) ||
      (body.role === "host" && !body.remove && !screenIds.length)
    )
      fail(400, "Select the screens this host may control.");
    const statement = body.remove
      ? db
          .prepare(
            "DELETE FROM studio_grants WHERE studio_id=? AND account_id=? AND role=?",
          )
          .bind(id, account.account_id, body.role)
      : db
          .prepare(
            "INSERT INTO studio_grants(studio_id,account_id,role,screen_ids_json,granted_by,granted_at) VALUES(?,?,?,?,?,?) ON CONFLICT(studio_id,account_id,role) DO UPDATE SET screen_ids_json=excluded.screen_ids_json,granted_by=excluded.granted_by,granted_at=excluded.granted_at",
          )
          .bind(
            id,
            account.account_id,
            body.role,
            JSON.stringify(body.role === "host" ? screenIds : []),
            identity.accountId,
            new Date().toISOString(),
          );
    const r = await commit(
      db,
      env,
      row,
      identity,
      body.remove ? "access_revoked" : "access_granted",
      {
        extra: [statement],
        details: {
          accountId: account.account_id,
          role: body.role,
          screenIds: body.role === "host" ? screenIds : [],
        },
      },
    );
    return json(await responseState(db, r.row, identity));
  }
  if (action === "pause" && target) {
    requirePermission(permissions, "manageScreens");
    noExtra(body, ["version", "paused"]);
    if (
      typeof body.paused !== "boolean" ||
      (!permissions.owner &&
        !permissions.admin &&
        !permissions.hostScreenIds.includes(target))
    )
      fail(403, "This screen is outside your access.");
    const draft = JSON.parse(row.draft),
      approved = row.approved ? JSON.parse(row.approved) : null;
    if (
      ![...draft.screens, ...(approved?.screens || [])].some(
        (s) => s.id === target,
      )
    )
      fail(404, "Screen not found.");
    const r = await commit(
      db,
      env,
      row,
      identity,
      body.paused ? "screen_paused" : "screen_resumed",
      {
        extra: [
          db
            .prepare(
              "INSERT INTO studio_screen_controls(studio_id,screen_id,paused,updated_by,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(studio_id,screen_id) DO UPDATE SET paused=excluded.paused,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
            )
            .bind(
              id,
              target,
              Number(body.paused),
              identity.accountId,
              new Date().toISOString(),
            ),
        ],
        details: { screenId: target },
      },
    );
    return json(await responseState(db, r.row, identity));
  }
  fail(404, "Studio action not found.");
}
