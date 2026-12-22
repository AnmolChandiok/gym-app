// Packs .open-next/assets into the Worker itself, so a deploy needs no separate asset upload.
// (Claude's cloud sessions can't do that upload: it uses a second, temporary key.)
import fs from "node:fs";
import path from "node:path";

const root = ".open-next/assets";
const out = ".open-next/static";
const TYPES = {
  ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8",
  ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
};
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const files = fs.readdirSync(root, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(root, f)).isFile() && f !== "_headers");
const imports = [];
const rows = [];
files.forEach((f, i) => {
  fs.copyFileSync(path.join(root, f), path.join(out, `${i}.asset`));
  imports.push(`import a${i} from "./static/${i}.asset";`);
  const url = "/" + f.split(path.sep).map(encodeURIComponent).join("/");
  rows.push(`  ${JSON.stringify(url)}: [a${i}, ${JSON.stringify(TYPES[path.extname(f)] ?? "application/octet-stream")}],`);
});
fs.writeFileSync(
  ".open-next/worker-static.js",
  `import app from "./worker.js";
export * from "./worker.js";
${imports.join("\n")}
const FILES = {
${rows.join("\n")}
};
export default {
  ...app,
  fetch(req, env, ctx) {
    const { pathname } = new URL(req.url);
    const file = (req.method === "GET" || req.method === "HEAD") && Object.hasOwn(FILES, pathname) ? FILES[pathname] : null;
    if (!file) return app.fetch(req, env, ctx);
    const cache = pathname.startsWith("/_next/static/") ? "public,max-age=31536000,immutable" : "public,max-age=0,must-revalidate";
    return new Response(req.method === "HEAD" ? null : file[0], { headers: { "content-type": file[1], "cache-control": cache } });
  },
};
`,
);
console.log(`Packed ${files.length} static files`);
