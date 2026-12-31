import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const EXCLUDED = new Set(["sw.js", "_headers", "404.html", "index.html"]);
const SW_LOGIC_VERSION = "sw-v5\n";

export function stripHtmlComments(html) {
  let out = "";
  let pos = 0;
  while (pos < html.length) {
    const start = html.indexOf("<!--", pos);
    if (start < 0) {
      out += html.slice(pos);
      break;
    }
    out += html.slice(pos, start);
    const end = html.indexOf("-->", start + 4);
    if (end < 0) break;
    pos = end + 3;
  }
  return out;
}

export function normalizeAssetPath(raw) {
  if (!raw) return null;
  if (raw.startsWith("/assets/")) return raw;
  if (raw.startsWith("./assets/")) return raw.slice(1);
  if (raw.startsWith("assets/")) return "/" + raw;
  return null;
}

export function extractHtmlAssetRefs(html) {
  const clean = stripHtmlComments(html);
  const refs = [];
  const seen = new Set();
  const tagRe = /<(script|link)\b([^>]*)>/gi;
  const srcAttrRe = /(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;
  const hrefAttrRe = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;
  let tagMatch;
  while ((tagMatch = tagRe.exec(clean)) !== null) {
    const tag = tagMatch[1].toLowerCase();
    const attrs = tagMatch[2];
    const attrMatch = (tag === "script" ? srcAttrRe : hrefAttrRe).exec(attrs);
    if (!attrMatch) continue;
    const rawVal = (attrMatch[1] ?? attrMatch[2] ?? attrMatch[3] ?? "").trim();
    const normalized = normalizeAssetPath(rawVal);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      refs.push(normalized);
    }
  }
  return refs;
}

export function parseHtmlAttributes(attrText) {
  const attrs = [];
  const attrRe = /([^\s"'=<>`/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = attrRe.exec(attrText)) !== null) {
    attrs.push({
      name: match[1].toLowerCase(),
      value: (match[2] ?? match[3] ?? match[4] ?? "").trim(),
    });
  }
  return attrs;
}

function splitHtmlCommentSegments(html) {
  const segments = [];
  let pos = 0;
  while (pos < html.length) {
    const start = html.indexOf("<!--", pos);
    if (start < 0) {
      segments.push({ comment: false, text: html.slice(pos) });
      break;
    }
    if (start > pos) {
      segments.push({ comment: false, text: html.slice(pos, start) });
    }
    const end = html.indexOf("-->", start + 4);
    if (end < 0) {
      segments.push({ comment: true, text: html.slice(start) });
      break;
    }
    segments.push({ comment: true, text: html.slice(start, end + 3) });
    pos = end + 3;
  }
  return segments;
}

export function extractBuildVersion(html) {
  const clean = stripHtmlComments(html);
  const metaRe = /<meta\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
  let match;
  while ((match = metaRe.exec(clean)) !== null) {
    const attrs = parseHtmlAttributes(match[1]);
    const nameAttr = attrs.find((a) => a.name === "name");
    if (!nameAttr || nameAttr.value.toLowerCase() !== "sr-mini-build") continue;
    const contentAttr = attrs.find((a) => a.name === "content");
    return contentAttr && contentAttr.value ? contentAttr.value : null;
  }
  return null;
}

export function stripBuildVersionMeta(html) {
  const metaLineRe = /[ \t]*<meta\b((?:"[^"]*"|'[^']*'|[^>"'])*)>\r?\n?/gi;
  return splitHtmlCommentSegments(html)
    .map((seg) => {
      if (seg.comment) return seg.text;
      return seg.text.replace(metaLineRe, (full, attrText) => {
        const isBuildMeta = parseHtmlAttributes(attrText).some(
          (a) => a.name === "name" && a.value.toLowerCase() === "sr-mini-build",
        );
        return isBuildMeta ? "" : full;
      });
    })
    .join("");
}

export function stampBuildVersion(html, buildVersion) {
  if (typeof buildVersion !== "string" || !buildVersion.trim()) {
    throw new Error("buildVersion must be a non-empty string.");
  }
  const stripped = stripBuildVersionMeta(html);
  const headCloseRe = /([ \t]*)<\/head>/i;
  let stamped = false;
  const out = splitHtmlCommentSegments(stripped)
    .map((seg) => {
      if (seg.comment || stamped) return seg.text;
      const match = headCloseRe.exec(seg.text);
      if (!match) return seg.text;
      stamped = true;
      const indent = match[1] ? `${match[1]}  ` : "  ";
      const tag = `${indent}<meta name="sr-mini-build" content="${buildVersion.trim()}" />\n`;
      return seg.text.slice(0, match.index) + tag + seg.text.slice(match.index);
    })
    .join("");
  if (!stamped) {
    throw new Error("HTML is missing </head> for sr-mini-build stamping.");
  }
  return out;
}

function inferRequiredHtmlRefs(precacheUrls) {
  return precacheUrls.filter((u) => /^\/assets\/.+\.(?:m?js|css)(?:$|[?#])/i.test(u));
}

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

export function buildSwSource(
  version,
  precacheUrls,
  requiredHtmlRefs = inferRequiredHtmlRefs(precacheUrls),
  requiredBuildVersion = null,
) {
  return `// Generated at build time by scripts/generate-sw.mjs. Do not edit manually.
const CACHE_NAME = "sr-mini-${version}";
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};
const REQUIRED_HTML_REFS = ${JSON.stringify(requiredHtmlRefs, null, 2)};
const REQUIRED_BUILD_VERSION = ${JSON.stringify(requiredBuildVersion)};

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

${stripHtmlComments.toString()}

${normalizeAssetPath.toString()}

${extractHtmlAssetRefs.toString()}

${parseHtmlAttributes.toString()}

${extractBuildVersion.toString()}

function htmlMatchesManifest(html) {
  const refs = extractHtmlAssetRefs(html);
  const refSet = new Set(refs);
  for (const reqRef of REQUIRED_HTML_REFS) {
    if (!refSet.has(reqRef)) return false;
  }
  const precacheSet = new Set(PRECACHE_URLS);
  for (const ref of refs) {
    if (!precacheSet.has(ref)) return false;
  }
  if (REQUIRED_BUILD_VERSION !== null && extractBuildVersion(html) !== REQUIRED_BUILD_VERSION) {
    return false;
  }
  return true;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        // Fetch and verify "/" first so stale split-brain HTML aborts before downloading new assets.
        const orderedUrls = PRECACHE_URLS.includes("/")
          ? ["/", ...PRECACHE_URLS.filter((u) => u !== "/")]
          : [...PRECACHE_URLS];
        for (const url of orderedUrls) {
          const res = await fetch(new Request(url, { cache: "reload" }));
          if (url === "/") {
            if (!isHtmlResponse(res)) {
              throw new Error("Invalid precache response for " + url);
            }
            const html = await res.clone().text();
            if (!htmlMatchesManifest(html)) {
              throw new Error("App shell HTML does not match SW asset manifest");
            }
          } else if (!isValidAssetResponse(res)) {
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

  const indexHtmlPath = path.join(distDir, "index.html");
  let indexHtmlText = "";
  try {
    indexHtmlText = fs.readFileSync(indexHtmlPath, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") {
      throw new Error("dist/index.html does not exist; run vite build first.");
    }
    throw err;
  }

  const strippedIndexHtml = stripBuildVersionMeta(indexHtmlText);
  const fileBuffers = new Map();
  for (const rel of files) {
    fileBuffers.set(rel, fs.readFileSync(path.join(distDir, rel)));
  }

  // Compute deterministic build version over stripped HTML + all precached files so repeated runs are idempotent.
  const buildHash = crypto.createHash("sha256");
  buildHash.update(SW_LOGIC_VERSION);
  buildHash.update("index.html");
  buildHash.update(Buffer.from(strippedIndexHtml, "utf8"));
  for (const rel of files) {
    buildHash.update(rel);
    buildHash.update(fileBuffers.get(rel));
  }
  const requiredBuildVersion = buildHash.digest("hex").slice(0, 12);
  const stampedHtml = stampBuildVersion(strippedIndexHtml, requiredBuildVersion);
  fs.writeFileSync(indexHtmlPath, stampedHtml, "utf8");

  const requiredHtmlRefs = extractHtmlAssetRefs(stampedHtml);
  if (requiredHtmlRefs.length === 0) {
    throw new Error("dist/index.html contains no /assets/ script or link references to lock into sw.js.");
  }
  if (extractBuildVersion(stampedHtml) !== requiredBuildVersion) {
    throw new Error("Failed to stamp deterministic sr-mini-build version into dist/index.html.");
  }

  const hash = crypto.createHash("sha256");
  hash.update(SW_LOGIC_VERSION);
  hash.update("index.html");
  hash.update(Buffer.from(stampedHtml, "utf8"));
  for (const rel of files) {
    hash.update(rel);
    hash.update(fileBuffers.get(rel));
  }
  const version = hash.digest("hex").slice(0, 12);
  const precacheUrls = ["/", ...files.map((rel) => `/${rel}`)];
  const precacheSet = new Set(precacheUrls);
  for (const ref of requiredHtmlRefs) {
    if (!precacheSet.has(ref)) {
      throw new Error(`dist/index.html references missing precache asset: ${ref}`);
    }
  }

  fs.writeFileSync(
    path.join(distDir, "sw.js"),
    buildSwSource(version, precacheUrls, requiredHtmlRefs, requiredBuildVersion),
    "utf8",
  );
  console.log(
    `Generated dist/sw.js (cache sr-mini-${version}, build ${requiredBuildVersion}, ${precacheUrls.length} precached entries, ${requiredHtmlRefs.length} locked HTML refs)`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  generateSw();
}
