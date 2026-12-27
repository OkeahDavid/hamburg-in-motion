import { mkdir, copyFile, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await mkdir("dist/client", { recursive: true });
await Promise.all([
  copyFile("src/index.html", "dist/client/index.html"),
  copyFile("src/style.css", "dist/client/style.css"),
  build({ entryPoints: ["src/app.js"], bundle: true, outfile: "dist/client/app.js", platform: "browser", format: "esm", target: "es2022" }),
  build({ entryPoints: { index: "src/server.ts", start: "src/node-server.ts" }, bundle: true, outdir: "dist/server", platform: "node", format: "esm", packages: "external", target: "node22" }),
]);
