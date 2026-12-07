import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createWorkspace } from "../public/studio-model.js";
const base = process.env.SNN_TEST_ORIGIN || "http://127.0.0.1:4185";
if (!["127.0.0.1", "localhost"].includes(new URL(base).hostname))
  throw new Error("Runtime fixtures must use a local test server.");
const call = async (path, body, token = "", origin = base) => {
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
};
const w = createWorkspace();
let r = await call("/api/studio", { workspace: w });
assert.equal(r.status, 201, JSON.stringify(r.data));
const { id, token } = r.data;
assert.equal((await call("/api/studio/" + id)).status, 401);
assert.equal(
  (
    await call(
      "/api/studio/" + id + "/withdraw",
      { version: 1 },
      token,
      "https://other.test",
    )
  ).status,
  403,
);
assert.equal(
  (
    await call(
      "/api/studio/" + id + "/approve",
      { version: 1, reviewer: "Test" },
      token,
    )
  ).status,
  409,
);
assert.equal(
  (await call("/api/studio/" + id + "/review", { version: 1 }, token)).status,
  400,
);
w.scenes.forEach((s) => (s.permissions = true));
r = await call(
  "/api/studio/" + id + "/save",
  { workspace: w, version: 1 },
  token,
);
assert.equal(r.status, 200, JSON.stringify(r.data));
let version = r.data.version;
assert.equal(
  (
    await call(
      "/api/studio/" + id + "/save",
      { workspace: w, version: 1 },
      token,
    )
  ).status,
  409,
);
r = await call("/api/studio/" + id + "/review", { version }, token);
version = r.data.version;
assert.equal(r.status, 200, JSON.stringify(r.data));
r = await call(
  "/api/studio/" + id + "/approve",
  { version, reviewer: "Runtime test" },
  token,
);
version = r.data.version;
assert.equal(r.status, 200, JSON.stringify(r.data));
r = await call("/api/studio/" + id + "/screen/main");
assert.equal(r.status, 200);
assert.equal(r.data.workspace.scenes.length, 6);
w.scenes[0].title = "Unapproved change";
r = await call("/api/studio/" + id + "/save", { workspace: w, version }, token);
version = r.data.version;
assert.equal(r.status, 200);
r = await call("/api/studio/" + id + "/screen/main");
assert.notEqual(r.data.workspace.scenes[0].title, "Unapproved change");
const bytes = await readFile(
  new URL("../public/assets/point-lookout.webp", import.meta.url),
);
let response = await fetch(base + "/api/studio/" + id + "/media", {
  method: "POST",
  headers: { Origin: base, Authorization: "Bearer " + token },
  body: bytes,
});
const uploaded = await response.json();
assert.equal(response.status, 201, JSON.stringify(uploaded));
response = await fetch(base + uploaded.url);
assert.equal(response.status, 200);
assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
response = await fetch(base + uploaded.url, {
  headers: { Range: "bytes=10-99" },
});
assert.equal(response.status, 206);
assert.deepEqual(
  Buffer.from(await response.arrayBuffer()),
  bytes.subarray(10, 100),
);
r = await call("/api/studio/" + id + "/withdraw", { version }, token);
assert.equal(r.status, 200);
r = await call("/api/studio/" + id + "/screen/main");
assert.equal(r.data.workspace, null);
console.log(
  "PASS: actual Workers runtime and D1 create, access control, origin check, review gate, optimistic concurrency, approval, isolated draft, streamed media with ranges, and withdrawal.",
);
