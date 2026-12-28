// Bundles the learner website's page script (kit-src) into public/legacy/kit/learner-web.js.
// "@/" points at the phone app's src, so the website uses the app's own data code.
import { build } from "esbuild";
import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
await build({
  entryPoints: [path.join(here, "main.ts")],
  bundle: true, minify: true, format: "iife", target: "es2019", sourcemap: false,
  outfile: path.join(here, "../public/legacy/kit/learner-web.js"),
  alias: { "@": path.join(here, "../../mobile/src"), "@eschool/shared": path.join(here, "../../packages/shared/src/index.ts") },
  logLevel: "info",
});
