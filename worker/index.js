import { validateWorkspace } from "../public/studio-model.js";
const encoder = new TextEncoder();
const MAX_JSON = 180000,
  MAX_MEDIA = 8 * 1024 * 1024,
  CHUNK = 256 * 1024;
function fault(status, message) {
  throw Object.assign(new Error(message), { status });
}
function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
async function digest(s) {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(s)),
  );
}
function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function bounded(request, max) {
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
async function payload(request) {
  try {
    return JSON.parse(
      new TextDecoder().decode(await bounded(request, MAX_JSON)),
    );
  } catch (e) {
    if (e.status) throw e;
    fault(400, "Check the submitted workspace.");
  }
}
function sameOrigin(request, url) {
  if (request.headers.get("Origin") !== url.origin)
    fault(403, "Use the studio on this website.");
}
async function authorise(request, row) {
  const token =
    request.headers.get("Authorization")?.replace(/^Bearer /, "") || "";
  const supplied = await digest(token);
  const expected = Uint8Array.from(row.token_hash.match(/../g), (x) =>
    parseInt(x, 16),
  );
  if (!crypto.subtle.timingSafeEqual(supplied, expected))
    fault(401, "Open the private studio link to edit this workspace.");
}
function summary(row) {
  return {
    id: row.id,
    draft: JSON.parse(row.draft),
    version: row.version,
    publishedVersion: row.published_version,
    status: row.status,
    history: JSON.parse(row.history),
    updatedAt: row.updated_at,
  };
}
function checked(w, publishing = false) {
  try {
    return validateWorkspace(w, { publishing });
  } catch (e) {
    fault(400, e.message);
  }
}
function mediaMime(bytes) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  const ascii = (a, b) => new TextDecoder().decode(bytes.slice(a, b));
  if (ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp") return "video/mp4";
  if (
    bytes[0] === 26 &&
    bytes[1] === 69 &&
    bytes[2] === 223 &&
    bytes[3] === 163
  )
    return "video/webm";
  fault(415, "Choose a JPG, PNG, WebP, MP4 or WebM file.");
}
async function mediaResponse(request, env, studioId, mediaId) {
  const meta = await env.STUDIO_DB.prepare(
    "SELECT mime,size FROM studio_media WHERE id=? AND studio_id=?",
  )
    .bind(mediaId, studioId)
    .first();
  if (!meta) return new Response("Media not found", { status: 404 });
  let start = 0,
    end = meta.size - 1,
    status = 200;
  const range = request.headers.get("Range");
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!m || (!m[1] && !m[2]))
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${meta.size}` },
      });
    if (!m[1]) {
      start = Math.max(0, meta.size - Number(m[2]));
    } else {
      start = Number(m[1]);
      end = m[2] ? Math.min(end, Number(m[2])) : end;
    }
    if (start > end || start >= meta.size)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${meta.size}` },
      });
    status = 206;
  }
  const headers = {
    "Content-Type": meta.mime,
    "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Referrer-Policy": "no-referrer",
  };
  if (status === 206)
    headers["Content-Range"] = `bytes ${start}-${end}/${meta.size}`;
  if (request.method === "HEAD") return new Response(null, { status, headers });
  let index = Math.floor(start / CHUNK);
  const last = Math.floor(end / CHUNK);
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        if (index > last) {
          controller.close();
          return;
        }
        const row = await env.STUDIO_DB.prepare(
          "SELECT data FROM studio_media_chunks WHERE media_id=? AND chunk_index=?",
        )
          .bind(mediaId, index)
          .first();
        if (!row) throw new Error("Missing media chunk");
        const bytes = new Uint8Array(row.data);
        controller.enqueue(
          bytes.slice(
            Math.max(0, start - index * CHUNK),
            Math.min(bytes.length, end - index * CHUNK + 1),
          ),
        );
        index++;
      } catch (e) {
        controller.error(e);
      }
    },
  });
  return new Response(stream, { status, headers });
}
async function api(request, env, url) {
  if (!env.STUDIO_DB) fault(503, "The studio database is not connected.");
  const db = env.STUDIO_DB.withSession
    ? env.STUDIO_DB.withSession("first-primary")
    : env.STUDIO_DB;
  env = { ...env, STUDIO_DB: db };
  const path = url.pathname;
  if (path === "/api/studio" && request.method === "POST") {
    sameOrigin(request, url);
    const body = await payload(request);
    const workspace = checked(body.workspace);
    const now = new Date().toISOString();
    const creator = hex(
      await digest(request.headers.get("CF-Connecting-IP") || "local"),
    );
    const row = await db
      .prepare(
        "SELECT SUM(CASE WHEN creator_hash=? THEN 1 ELSE 0 END) AS own,COUNT(*) AS total FROM studios WHERE created_at>=?",
      )
      .bind(creator, new Date(Date.now() - 86400000).toISOString())
      .first();
    if (row.own >= 10 || row.total >= 100)
      fault(
        429,
        "The trial workspace limit has been reached. Use an existing private studio link.",
      );
    const id = crypto.randomUUID(),
      token = hex(crypto.getRandomValues(new Uint8Array(32)));
    await db
      .prepare(
        "INSERT INTO studios(id,token_hash,draft,created_at,updated_at,creator_hash) VALUES(?,?,?,?,?,?)",
      )
      .bind(
        id,
        hex(await digest(token)),
        JSON.stringify(workspace),
        now,
        now,
        creator,
      )
      .run();
    return json({ id, token, version: 1, status: "draft" }, 201);
  }
  const m =
    /^\/api\/studio\/([a-f0-9-]{36})(?:\/(screen|seen|media|save|review|approve|withdraw)(?:\/([a-zA-Z0-9-]{1,60}))?)?$/.exec(
      path,
    );
  if (!m) fault(404, "Studio route not found.");
  const [, id, action, target] = m;
  const row = await db
    .prepare("SELECT * FROM studios WHERE id=?")
    .bind(id)
    .first();
  if (!row) fault(404, "Workspace not found.");
  if (action === "screen" && target && request.method === "GET") {
    const approved = row.approved ? JSON.parse(row.approved) : null;
    if (!approved)
      return json({
        version: row.published_version,
        workspace: null,
        demo: true,
        serverTime: new Date().toISOString(),
      });
    const screen = approved.screens.find((s) => s.id === target);
    if (!screen) fault(404, "This screen is not in the approved workspace.");
    return json({
      version: row.published_version,
      workspace: {
        name: approved.name,
        reviewedAt: approved.reviewedAt,
        reviewedBy: approved.reviewedBy,
        screens: [screen],
        scenes: approved.scenes.filter((s) => s.screenIds.includes(target)),
      },
      demo: true,
      serverTime: new Date().toISOString(),
    });
  }
  if (action === "seen" && target && request.method === "POST") {
    sameOrigin(request, url);
    const body = await payload(request);
    const approved = row.approved ? JSON.parse(row.approved) : null;
    if (!approved?.screens.some((s) => s.id === target))
      fault(404, "Screen not found.");
    if (
      !Number.isInteger(body.version) ||
      body.version !== row.published_version ||
      typeof body.sceneId !== "string" ||
      body.sceneId.length > 60
    )
      fault(400, "Check the player version.");
    await db
      .prepare(
        "INSERT INTO studio_seen(studio_id,screen_id,version,scene_id,seen_at) VALUES(?,?,?,?,?) ON CONFLICT(studio_id,screen_id) DO UPDATE SET version=excluded.version,scene_id=excluded.scene_id,seen_at=excluded.seen_at WHERE studio_seen.seen_at < ?",
      )
      .bind(
        id,
        target,
        body.version,
        body.sceneId,
        new Date().toISOString(),
        new Date(Date.now() - 45000).toISOString(),
      )
      .run();
    return json({ ok: true });
  }
  await authorise(request, row);
  if (!action && request.method === "GET") {
    const seen = await db
      .prepare(
        "SELECT screen_id,version,scene_id,seen_at FROM studio_seen WHERE studio_id=?",
      )
      .bind(id)
      .all();
    return json({ ...summary(row), seen: seen.results });
  }
  if (request.method !== "POST") fault(405, "Use a supported studio action.");
  sameOrigin(request, url);
  if (action === "media") {
    const size = Number(request.headers.get("Content-Length"));
    const quota = await db
      .prepare(
        "SELECT COALESCE(SUM(size),0) AS bytes,COUNT(*) AS files FROM studio_media WHERE studio_id=?",
      )
      .bind(id)
      .first();
    if (
      quota.files >= 30 ||
      quota.bytes + Math.max(size, MAX_MEDIA) > 32 * 1024 * 1024
    )
      fault(
        413,
        "This trial holds up to 30 files and 32 MB. Use a public media URL for larger files.",
      );
    const bytes = await bounded(request, MAX_MEDIA);
    const mime = mediaMime(bytes);
    const mediaId = crypto.randomUUID();
    const statements = [
      db
        .prepare(
          "INSERT INTO studio_media(id,studio_id,mime,size,created_at) VALUES(?,?,?,?,?)",
        )
        .bind(mediaId, id, mime, bytes.length, new Date().toISOString()),
    ];
    for (let i = 0; i < bytes.length; i += CHUNK)
      statements.push(
        db
          .prepare(
            "INSERT INTO studio_media_chunks(media_id,chunk_index,data) VALUES(?,?,?)",
          )
          .bind(mediaId, i / CHUNK, bytes.slice(i, i + CHUNK).buffer),
      );
    await db.batch(statements);
    return json(
      {
        url: `/media/${id}/${mediaId}`,
        type: mime.startsWith("video/") ? "video" : "image",
      },
      201,
    );
  }
  const body = await payload(request);
  if (body.version !== row.version)
    fault(
      409,
      "This workspace changed on another device. Reload before saving so its changes are preserved.",
    );
  const now = new Date().toISOString();
  let draft = JSON.parse(row.draft),
    approved = row.approved,
    status = row.status,
    published = row.published_version;
  if (action === "save") {
    draft = checked(body.workspace);
    status = "draft";
  } else if (action === "review") {
    checked(draft, true);
    status = "review";
  } else if (action === "approve") {
    if (row.status !== "review")
      fault(409, "Send the saved draft for review before approving.");
    if (
      typeof body.reviewer !== "string" ||
      !body.reviewer.trim() ||
      body.reviewer.length > 100
    )
      fault(400, "Add the reviewer name or role.");
    checked(draft, true);
    approved = JSON.stringify({
      ...draft,
      reviewedBy: body.reviewer.trim(),
      reviewedAt: now,
    });
    status = "approved";
    published++;
  } else if (action === "withdraw") {
    approved = null;
    status = "withdrawn";
    published++;
  } else fault(404, "Studio action not found.");
  const history = JSON.parse(row.history);
  history.unshift({
    action,
    at: now,
    reviewer: action === "approve" ? body.reviewer.trim() : undefined,
  });
  const result = await db
    .prepare(
      "UPDATE studios SET draft=?,approved=?,status=?,published_version=?,version=version+1,history=?,updated_at=? WHERE id=? AND version=?",
    )
    .bind(
      JSON.stringify(draft),
      approved,
      status,
      published,
      JSON.stringify(history.slice(0, 40)),
      now,
      id,
      body.version,
    )
    .run();
  if (!result.meta.changes)
    fault(409, "Another device saved first. Reload before saving.");
  return json({
    version: row.version + 1,
    publishedVersion: published,
    status,
    history: history.slice(0, 40),
  });
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/api/studio"))
        return await api(request, env, url);
      const media = /^\/media\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(
        url.pathname,
      );
      if (media && ["GET", "HEAD"].includes(request.method))
        return await mediaResponse(request, env, media[1], media[2]);
      return env.ASSETS.fetch(request);
    } catch (e) {
      if (!e.status)
        console.error(
          JSON.stringify({
            event: "studio_error",
            path: url.pathname,
            message: e.message,
          }),
        );
      return json(
        {
          error: e.status
            ? e.message
            : "The studio could not complete that action. Try again.",
        },
        e.status || 500,
      );
    }
  },
};
