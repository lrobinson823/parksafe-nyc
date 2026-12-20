// MapLibre draws the map in a background worker, which the browser has to load
// as its own file. This puts a copy of the installed version in public/.
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(import.meta.resolve("maplibre-gl/dist/maplibre-gl-worker.mjs"));
const folder = fileURLToPath(new URL("../public/", import.meta.url));
mkdirSync(folder, { recursive: true });
copyFileSync(source, `${folder}maplibre-gl-worker.js`);
