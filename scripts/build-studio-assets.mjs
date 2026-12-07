import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { templates } from "../public/studio-model.js";
const files = [...new Set(templates.map((t) => t.image))];
const manifest = {};
for (const path of files) {
  const data = await readFile(
    new URL("../public/" + path.slice(2), import.meta.url),
  );
  manifest[path] = {
    sha256: createHash("sha256").update(data).digest("hex"),
    bytes: data.length,
    mime: "image/webp",
  };
}
const output =
  "export const ASSET_DIGESTS = " + JSON.stringify(manifest, null, 2) + ";\n";
const destination = new URL("../worker/asset-manifest.js", import.meta.url);
if (process.argv.includes("--check")) {
  if ((await readFile(destination, "utf8")) !== output)
    throw new Error(
      "Packaged media changed. Review and rebuild its digest manifest.",
    );
} else await writeFile(destination, output);
