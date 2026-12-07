import { studioApi } from "./studio-api.js";
import { authProxy, isAuthPath } from "./moderation.js";
import { mediaResponse } from "./media.js";
import { json } from "./io.js";
function secureApp(response) {
  const result = new Response(response.body, response);
  result.headers.set("X-Content-Type-Options", "nosniff");
  result.headers.set("Referrer-Policy", "same-origin");
  result.headers.set("X-Frame-Options", "DENY");
  result.headers.set("Cache-Control", "no-store");
  result.headers.set(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: https: data:; media-src 'self' blob: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  );
  return result;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (isAuthPath(url.pathname)) return await authProxy(request, env, url);
      if (url.pathname.startsWith("/api/auth/"))
        return json(
          { error: "Use the Ready SETCO portal to manage account security." },
          404,
        );
      if (url.pathname.startsWith("/api/studio"))
        return await studioApi(request, env, url);
      const media = /^\/media\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(
        url.pathname,
      );
      if (media && ["GET", "HEAD"].includes(request.method))
        return await mediaResponse(request, env, media[1], media[2]);
      const response = await env.ASSETS.fetch(request);
      return /^\/(?:studio|display)(?:\.html)?$/.test(url.pathname)
        ? secureApp(response)
        : response;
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
