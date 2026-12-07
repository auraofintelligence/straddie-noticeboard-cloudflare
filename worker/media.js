import { fail, identityFor, permissionsFor } from "./moderation.js";
const CHUNK = 256 * 1024;
export function mediaMime(bytes) {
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
  fail(415, "Choose a JPG, PNG, WebP, MP4 or WebM file.");
}
export async function mediaResponse(request, env, studioId, mediaId) {
  const meta = await env.STUDIO_DB.prepare(
    "SELECT mime,size,is_public FROM studio_media WHERE id=? AND studio_id=?",
  )
    .bind(mediaId, studioId)
    .first();
  if (!meta) return new Response("Media not found", { status: 404 });
  if (!meta.is_public) {
    const who = await identityFor(request, env);
    const row = await env.STUDIO_DB.prepare("SELECT * FROM studios WHERE id=?")
      .bind(studioId)
      .first();
    const p = await permissionsFor(env.STUDIO_DB, row, who);
    const submitted =
      row.status === "review" && row.submission_json
        ? JSON.parse(row.submission_json)
        : null;
    const path = "/media/" + studioId + "/" + mediaId;
    if (!p.edit && !p.admin && !(p.review && submitted?.assets?.[path]))
      fail(403, "This media is awaiting publication.");
  }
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
    "Cache-Control": meta.is_public
      ? "public, max-age=86400"
      : "private, no-store",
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
