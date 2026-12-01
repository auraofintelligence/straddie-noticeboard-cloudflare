import robots from "./public/robots.txt";

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/robots.txt") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      return new Response(request.method === "HEAD" ? null : robots, {
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" }
      });
    }
    return env.ASSETS.fetch(request);
  }
};
