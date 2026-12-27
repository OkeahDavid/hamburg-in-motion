import { mkdir, copyFile, rm, cp } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });
await mkdir("dist/client", { recursive: true });
await Promise.all([
  copyFile("src/index.html", "dist/client/index.html"),
  copyFile("src/style.css", "dist/client/style.css"),
  copyFile("src/data/tracker-paths.json", "dist/client/tracker-paths.json"),
  copyFile("src/data/tracker-trips.json", "dist/client/tracker-trips.json"),
  cp("src/fonts", "dist/client/fonts", { recursive: true }),
  copyFile("node_modules/leaflet/dist/leaflet.css", "dist/client/leaflet.css"),
  cp("node_modules/leaflet/dist/images", "dist/client/images", { recursive: true }),
  copyFile("node_modules/maplibre-gl/dist/maplibre-gl.css", "dist/client/maplibre-gl.css"),
  copyFile("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "dist/client/maplibre-gl-worker.mjs"),
  build({ entryPoints: ["src/app.js"], bundle: true, outfile: "dist/client/app.js", platform: "browser", format: "esm", target: "es2022" }),
  build({ entryPoints: { index: "src/server.ts", start: "src/node-server.ts" }, bundle: true, outdir: "dist/server", platform: "node", format: "esm", packages: "external", target: "node22" }),
]);
