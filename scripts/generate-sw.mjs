import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const EXCLUDED = new Set(["sw.js", "_headers", "404.html", "index.html"]);
const SW_LOGIC_VERSION = "sw-v3\n";

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

export function buildSwSource(version, precacheUrls) {
  return `// Generated at build time by scripts/generate-sw.mjs. Do not edit manually.
const CACHE_NAME = "sr-mini-${version}";
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

function isHtmlResponse(res) {
  if (!res || !res.ok || res.type !== "basic" || res.redirected) return false;
  const ct = res.headers.get("content-type") || "";
  return /^text\\/html\\s*(?:;|$)/i.test(ct.trim());
}

function isValidAssetResponse(res) {
  if (!res || !res.ok || res.type !== "basic" || res.redirected) return false;
  return !isHtmlResponse(res);
}

function isAppShellPath(pathname) {
  return pathname === "/" || pathname === "/index.html";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        for (const url of PRECACHE_URLS) {
          const res = await fetch(new Request(url, { cache: "reload" }));
          const valid = url === "/" ? isHtmlResponse(res) : isValidAssetResponse(res);
          if (!valid) {
            throw new Error("Invalid precache response for " + url);
          }
          await cache.put(url, res);
        }
      } catch (err) {
        await caches.delete(CACHE_NAME);
        throw err;
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k.startsWith("sr-mini-")).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    if (isAppShellPath(url.pathname)) {
      event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
          const cached = await cache.match("/");
          if (isHtmlResponse(cached)) return cached;
          try {
            return await fetch(req);
          } catch {
            return Response.error();
          }
        }),
      );
      return;
    }

    // Never overwrite the "/" app-shell cache when navigating directly to non-shell assets (e.g. SVG).
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(req)) || Response.error();
      }),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (isValidAssetResponse(res)) {
        const copy = res.clone();
        event.waitUntil(cache.put(req, copy).catch(() => undefined));
      }
      return res;
    }),
  );
});
`;
}

function generateSw() {
  const distDir = path.resolve("dist");
  let walked;
  try {
    walked = walk(distDir);
  } catch (err) {
    if (err && err.code === "ENOENT") {
      throw new Error("dist/ does not exist; run vite build first.");
    }
    throw err;
  }

  const files = walked
    .map((f) => path.relative(distDir, f).split(path.sep).join("/"))
    .filter((rel) => !EXCLUDED.has(rel))
    .sort();

  const hash = crypto.createHash("sha256");
  hash.update(SW_LOGIC_VERSION);
  const indexHtmlPath = path.join(distDir, "index.html");
  try {
    const indexHtml = fs.readFileSync(indexHtmlPath);
    hash.update("index.html");
    hash.update(indexHtml);
  } catch (err) {
    if (!err || err.code !== "ENOENT") {
      throw err;
    }
  }
  for (const rel of files) {
    hash.update(rel);
    hash.update(fs.readFileSync(path.join(distDir, rel)));
  }
  const version = hash.digest("hex").slice(0, 12);
  const precacheUrls = ["/", ...files.map((rel) => `/${rel}`)];

  fs.writeFileSync(path.join(distDir, "sw.js"), buildSwSource(version, precacheUrls), "utf8");
  console.log(`Generated dist/sw.js (cache sr-mini-${version}, ${precacheUrls.length} precached entries)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  generateSw();
}
