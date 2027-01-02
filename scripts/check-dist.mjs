import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { extractBuildVersion, extractHtmlAssetRefs } from "./generate-sw.mjs";

const distDir = path.resolve("dist");
const itchZipPath = path.resolve("dist-itch/sr-mini-itch.zip");

function containsPrivateSrDemoLink(text) {
  let normalized = text.replace(/\\\//g, "/");
  // Safely decode percent-encoded ASCII sequences so %2d/%2f cannot bypass the check.
  normalized = normalized.replace(/(?:%[0-9a-fA-F]{2})+/g, (seq) => {
    try {
      return decodeURIComponent(seq);
    } catch {
      return seq;
    }
  });
  return /(?:https?:)?\/\/(?:www\.)?github\.com(?::\d+)?\/+Hoshivel\/+sr-demo(?=[/"'`\s?#).]|$)/i.test(normalized);
}

const required = [
  "index.html",
  "404.html",
  "_headers",
  "sw.js",
  "favicon.svg",
  "manifest.webmanifest",
];

function readFileOrNull(filePath) {
  try {
    return fs.readFileSync(filePath);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "EISDIR")) {
      return null;
    }
    throw err;
  }
}

function readDirOrEmpty(dirPath) {
  try {
    return fs.readdirSync(dirPath);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
      return [];
    }
    throw err;
  }
}

const errors = [];
const requiredBuffers = new Map();

for (const rel of required) {
  const buf = readFileOrNull(path.join(distDir, rel));
  if (!buf || buf.length === 0) {
    errors.push(`Missing or empty required file: dist/${rel}`);
  } else {
    requiredBuffers.set(rel, buf);
  }
}

const zipBuf = readFileOrNull(itchZipPath);
if (!zipBuf || zipBuf.length === 0) {
  errors.push("Missing or empty itch.io package: dist-itch/sr-mini-itch.zip");
} else if (zipBuf.length < 22 || zipBuf.readUInt32LE(0) !== 0x04034b50) {
  errors.push("dist-itch/sr-mini-itch.zip is not a valid ZIP archive");
} else {
  const entries = readZipEntries(zipBuf);
  const names = entries.map((e) => e.name);
  if (!names.includes("index.html")) {
    errors.push("dist-itch/sr-mini-itch.zip is missing index.html");
  }
  if (names.some((name) => name === "sw.js" || name.endsWith("/sw.js"))) {
    errors.push("dist-itch/sr-mini-itch.zip must not bundle sw.js");
  }
  for (const entry of entries) {
    if (!/\.(?:html|js|mjs|css|webmanifest|svg)$/i.test(entry.name)) continue;
    const content = entry.data.toString("utf8");
    if (containsPrivateSrDemoLink(content)) {
      errors.push(`dist-itch/sr-mini-itch.zip:${entry.name} links to private repository github.com/Hoshivel/sr-demo`);
    }
  }
}

function readZipEntries(buf) {
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return [];
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let ptr = buf.readUInt32LE(eocdOffset + 16);
  const entries = [];
  for (let i = 0; i < totalEntries && ptr + 46 <= buf.length; i += 1) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOffset = buf.readUInt32LE(ptr + 42);
    const nameStart = ptr + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buf.length) break;
    const name = buf.toString("utf8", nameStart, nameEnd);
    let data = Buffer.alloc(0);
    if (localOffset + 30 <= buf.length && buf.readUInt32LE(localOffset) === 0x04034b50) {
      const localNameLen = buf.readUInt16LE(localOffset + 26);
      const localExtraLen = buf.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compSize;
      if (dataEnd <= buf.length) {
        const raw = buf.subarray(dataStart, dataEnd);
        if (method === 0) {
          data = raw;
        } else if (method === 8) {
          data = zlib.inflateRawSync(raw);
        }
      }
    }
    entries.push({ name, data });
    ptr = nameEnd + extraLen + commentLen;
  }
  return entries;
}

// Verify every precache entry and locked HTML ref in sw.js matches dist/.
const swBuf = requiredBuffers.get("sw.js");
if (swBuf) {
  const swText = swBuf.toString("utf8");
  const arrMatch = swText.match(/const PRECACHE_URLS = (\[[\s\S]*?\]);/);
  const reqMatch = swText.match(/const REQUIRED_HTML_REFS = (\[[\s\S]*?\]);/);
  const buildVerMatch = swText.match(/const REQUIRED_BUILD_VERSION = (null|"[^"]*");/);
  let precacheSet = new Set();
  if (!arrMatch) {
    errors.push("dist/sw.js is missing PRECACHE_URLS array");
  } else {
    const urls = JSON.parse(arrMatch[1]);
    precacheSet = new Set(urls);
    for (const u of urls) {
      if (u === "/") continue;
      const rel = u.replace(/^\//, "");
      if (readFileOrNull(path.join(distDir, rel)) === null) {
        errors.push(`SW precache URL not found in dist/: ${u}`);
      }
    }
  }
  if (!reqMatch) {
    errors.push("dist/sw.js is missing REQUIRED_HTML_REFS array");
  } else {
    const lockedRefs = JSON.parse(reqMatch[1]);
    if (lockedRefs.length === 0) {
      errors.push("dist/sw.js REQUIRED_HTML_REFS must not be empty");
    }
    const indexHtmlBuf = requiredBuffers.get("index.html");
    const indexHtmlText = indexHtmlBuf ? indexHtmlBuf.toString("utf8") : "";
    const htmlRefs = extractHtmlAssetRefs(indexHtmlText);
    const htmlRefSet = new Set(htmlRefs);
    const lockedSet = new Set(lockedRefs);
    for (const ref of lockedRefs) {
      if (!precacheSet.has(ref)) {
        errors.push(`SW REQUIRED_HTML_REFS entry missing from PRECACHE_URLS: ${ref}`);
      }
      if (!htmlRefSet.has(ref)) {
        errors.push(`SW REQUIRED_HTML_REFS entry missing from dist/index.html: ${ref}`);
      }
    }
    for (const ref of htmlRefs) {
      if (!lockedSet.has(ref)) {
        errors.push(`dist/index.html asset ref missing from SW REQUIRED_HTML_REFS: ${ref}`);
      }
    }
    const embeddedBuildVer = extractBuildVersion(indexHtmlText);
    const lockedBuildVer = buildVerMatch ? JSON.parse(buildVerMatch[1]) : undefined;
    if (embeddedBuildVer === null) {
      errors.push('dist/index.html is missing <meta name="sr-mini-build"> build version tag');
    } else if (lockedBuildVer === null || lockedBuildVer === undefined) {
      errors.push("dist/sw.js must lock a non-null REQUIRED_BUILD_VERSION matching dist/index.html");
    } else if (lockedBuildVer !== embeddedBuildVer) {
      errors.push(`SW REQUIRED_BUILD_VERSION (${lockedBuildVer}) does not match dist/index.html (${embeddedBuildVer})`);
    }
  }
}

const allowedOrigins = new Set([
  "https://demo.sr.hoshivel.com",
  "https://sr.hoshivel.com",
  "https://github.com",
]);

const staticFiles = ["index.html", "404.html", "manifest.webmanifest", "favicon.svg"];
for (const rel of staticFiles) {
  const buf = requiredBuffers.get(rel);
  if (!buf) continue;
  const content = buf.toString("utf8");
  const allowSvgXmlns = rel === "favicon.svg";
  const urls = content.match(/https?:\/\/[A-Za-z0-9.-]+/g) ?? [];
  for (const u of urls) {
    if (allowSvgXmlns && (u === "http://www.w3.org" || u === "https://www.w3.org")) {
      continue;
    }
    errors.push(`dist/${rel} contains unexpected external URL: ${u}`);
  }
  if (/wss?:\/\//i.test(content) || /\burl\(\s*['"]?\/\//i.test(content) || /\b(?:href|src)\s*=\s*['"]\/\//i.test(content)) {
    errors.push(`dist/${rel} contains protocol-relative or WebSocket URL`);
  }
}

const assetsDir = path.join(distDir, "assets");
for (const file of readDirOrEmpty(assetsDir)) {
  const buf = readFileOrNull(path.join(assetsDir, file));
  if (!buf) continue;
  if (file.endsWith(".css")) {
    const css = buf.toString("utf8");
    if (/\burl\(\s*['"]?(?:https?:)?\/\//i.test(css) || /wss?:\/\//i.test(css)) {
      errors.push(`dist/assets/${file} contains forbidden external or protocol-relative URL`);
    }
    if (containsPrivateSrDemoLink(css)) {
      errors.push(`dist/assets/${file} links to private repository github.com/Hoshivel/sr-demo`);
    }
    const urls = css.match(/https?:\/\/[A-Za-z0-9.-]+/g) ?? [];
    for (const u of urls) {
      if (!allowedOrigins.has(u)) {
        errors.push(`dist/assets/${file} references unapproved external origin: ${u}`);
      }
    }
    continue;
  }
  if (!file.endsWith(".js")) continue;
  const code = buf.toString("utf8");
  if (
    /\bWebSocket\s*\(/.test(code) ||
    /\bEventSource\s*\(/.test(code) ||
    /\bXMLHttpRequest\b/.test(code) ||
    /\bsendBeacon\s*\(/.test(code) ||
    /wss?:\/\//i.test(code)
  ) {
    errors.push(`dist/assets/${file} contains forbidden realtime or network client call`);
  }
  if (/\bfetch\s*\(/.test(code)) {
    errors.push(`dist/assets/${file} contains forbidden fetch() call`);
  }
  if (containsPrivateSrDemoLink(code)) {
    errors.push(`dist/assets/${file} links to private repository github.com/Hoshivel/sr-demo`);
  }
  const urls = code.match(/https?:\/\/[A-Za-z0-9.-]+/g) ?? [];
  for (const u of urls) {
    if (
      allowedOrigins.has(u) ||
      u === "http://www.w3.org" ||
      u === "https://www.w3.org"
    ) {
      continue;
    }
    errors.push(`dist/assets/${file} references unapproved external origin: ${u}`);
  }
}

if (errors.length > 0) {
  console.error("dist audit failed:");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}
console.log("dist audit passed: dist/, sw.js, and dist-itch/sr-mini-itch.zip verified with zero forbidden calls.");
