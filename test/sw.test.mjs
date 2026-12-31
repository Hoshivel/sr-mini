import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  buildSwSource,
  extractBuildVersion,
  extractHtmlAssetRefs,
  stampBuildVersion,
  stripBuildVersionMeta,
} from "../scripts/generate-sw.mjs";

const ORIGIN = "https://mini.example";

function makeResponse(body, { status = 200, contentType = "text/html; charset=utf-8", type = "basic", redirected = false } = {}) {
  const headers = new Map([["content-type", contentType]]);
  return {
    ok: status >= 200 && status < 300,
    status,
    type,
    redirected,
    body,
    headers: { get: (k) => headers.get(k.toLowerCase()) ?? null },
    async text() {
      return String(body);
    },
    clone() {
      return makeResponse(body, { status, contentType, type, redirected });
    },
  };
}

function createSwHarness({
  version = "newver123456",
  precacheUrls = ["/", "/favicon.svg"],
  requiredHtmlRefs,
  requiredBuildVersion = null,
  initialCaches = {},
  sharedStore,
  fetchImpl,
} = {}) {
  const store = sharedStore ?? new Map();
  if (!sharedStore) {
    for (const [name, entries] of Object.entries(initialCaches)) {
      const map = new Map();
      for (const [k, v] of Object.entries(entries)) map.set(k, v);
      store.set(name, map);
    }
  }

  const normalizeKey = (reqOrUrl) => {
    const raw = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
    const u = new URL(raw, ORIGIN);
    return u.origin === ORIGIN ? `${u.pathname}${u.search}` : u.toString();
  };

  class FakeRequest {
    constructor(input, init = {}) {
      this.url = typeof input === "string" ? new URL(input, ORIGIN).toString() : input.url;
      this.method = init.method ?? "GET";
      this.mode = init.mode ?? "cors";
      this.cache = init.cache ?? "default";
    }
  }

  const makeCacheObj = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const map = store.get(name);
    return {
      async put(req, res) {
        map.set(normalizeKey(req), res);
      },
      async match(req) {
        return map.get(normalizeKey(req));
      },
    };
  };

  const caches = {
    async open(name) {
      return makeCacheObj(name);
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name) {
      return store.delete(name);
    },
    async match(req) {
      for (const map of store.values()) {
        const hit = map.get(normalizeKey(req));
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const listeners = new Map();
  let skipWaitingCalled = false;
  let claimCalled = false;

  const self = {
    location: new URL(ORIGIN),
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    skipWaiting() {
      skipWaitingCalled = true;
    },
    clients: {
      claim() {
        claimCalled = true;
      },
    },
  };

  const ResponseCtor = {
    error: () => ({ ok: false, status: 0, type: "error", redirected: false, headers: { get: () => null } }),
  };

  const src = buildSwSource(version, precacheUrls, requiredHtmlRefs, requiredBuildVersion);
  vm.runInNewContext(src, {
    self,
    caches,
    fetch: fetchImpl,
    Request: FakeRequest,
    URL,
    Response: ResponseCtor,
  });

  async function dispatchLifecycle(type) {
    const waited = [];
    const fn = listeners.get(type);
    assert.ok(fn, `missing listener ${type}`);
    fn({ waitUntil: (p) => waited.push(p) });
    await Promise.all(waited);
  }

  async function dispatchFetch(path, { mode = "navigate", method = "GET" } = {}) {
    const waited = [];
    let responded;
    const fn = listeners.get("fetch");
    assert.ok(fn, "missing fetch listener");
    fn({
      request: { url: new URL(path, ORIGIN).toString(), mode, method },
      respondWith: (p) => {
        responded = p;
      },
      waitUntil: (p) => waited.push(p),
    });
    const res = await responded;
    await Promise.all(waited);
    return { res, waitedCount: waited.length };
  }

  return {
    store,
    dispatchLifecycle,
    dispatchFetch,
    get skipWaitingCalled() {
      return skipWaitingCalled;
    },
    get claimCalled() {
      return claimCalled;
    },
  };
}

test("SW activate removes old sr-mini cache and preserves valid new cache", async () => {
  const poisonedHtml = makeResponse("SVG_BYTES", { contentType: "image/svg+xml" });
  const freshHtml = makeResponse("<!doctype html><title>Mini</title>", { contentType: "text/html; charset=utf-8" });
  const seenCaches = [];
  const harness = createSwHarness({
    initialCaches: {
      "sr-mini-old000000000": { "/": poisonedHtml },
    },
    fetchImpl: async (req) => {
      seenCaches.push(req.cache);
      if (req.url.endsWith(".svg")) return makeResponse("<svg/>", { contentType: "image/svg+xml" });
      return freshHtml.clone();
    },
  });

  await harness.dispatchLifecycle("install");
  assert.deepEqual(seenCaches, ["reload", "reload"]);
  assert.equal(harness.skipWaitingCalled, true);
  await harness.dispatchLifecycle("activate");
  assert.equal(harness.claimCalled, true);
  assert.equal(harness.store.has("sr-mini-old000000000"), false);
  assert.equal(harness.store.has("sr-mini-newver123456"), true);
});

test("SW serves app-shell cache-first and never overwrites / cache for non-shell or redirected /index.html navigations", async () => {
  let online = true;
  let rootFetchCount = 0;
  const freshHtml = makeResponse("<!doctype html><html>ok</html>", { contentType: "text/html; charset=utf-8" });
  const harness = createSwHarness({
    fetchImpl: async (req) => {
      if (!online) throw new TypeError("Failed to fetch");
      const u = new URL(req.url);
      if (u.pathname === "/favicon.svg") return makeResponse("<svg/>", { contentType: "image/svg+xml" });
      if (u.pathname === "/index.html") {
        return makeResponse("<!doctype html><html>redirected</html>", {
          contentType: "text/html; charset=utf-8",
          redirected: true,
        });
      }
      rootFetchCount += 1;
      return freshHtml.clone();
    },
  });

  await harness.dispatchLifecycle("install");
  await harness.dispatchLifecycle("activate");
  assert.equal(rootFetchCount, 1);

  const svgNav = await harness.dispatchFetch("/favicon.svg", { mode: "navigate" });
  assert.equal(svgNav.res.headers.get("content-type"), "image/svg+xml");
  assert.equal(svgNav.waitedCount, 0);

  const idxNav = await harness.dispatchFetch("/index.html", { mode: "navigate" });
  assert.equal(idxNav.res.body, "<!doctype html><html>ok</html>");
  assert.equal(idxNav.waitedCount, 0);

  const enNav = await harness.dispatchFetch("/?lang=en", { mode: "navigate" });
  assert.equal(enNav.res.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(enNav.waitedCount, 0);
  assert.equal(rootFetchCount, 1);

  online = false;
  const offlineEn = await harness.dispatchFetch("/?lang=en", { mode: "navigate" });
  assert.equal(offlineEn.res.ok, true);
  assert.equal(offlineEn.res.body, "<!doctype html><html>ok</html>");

  harness.store.get("sr-mini-newver123456").set("/", makeResponse("BAD", { contentType: "image/svg+xml" }));
  const poisonedOffline = await harness.dispatchFetch("/?lang=en", { mode: "navigate" });
  assert.equal(poisonedOffline.res.type, "error");
});

test("SW rejects text/html SPA fallback for asset requests and handles RFC 9110 whitespace", async () => {
  const harness = createSwHarness({
    fetchImpl: async (req) => {
      const u = new URL(req.url);
      if (u.pathname === "/assets/missing.js") {
        return makeResponse("<!doctype html>fallback", { contentType: "text/html ; charset=utf-8" });
      }
      if (u.pathname === "/") {
        return makeResponse("<!doctype html>shell", { contentType: "text/html ; charset=utf-8" });
      }
      return makeResponse("<svg/>", { contentType: "image/svg+xml" });
    },
  });

  await harness.dispatchLifecycle("install");
  await harness.dispatchLifecycle("activate");

  const assetFallback = await harness.dispatchFetch("/assets/missing.js", { mode: "no-cors" });
  assert.equal(assetFallback.waitedCount, 0);
  assert.equal(harness.store.get("sr-mini-newver123456").has("/assets/missing.js"), false);

  const rootWs = await harness.dispatchFetch("/?lang=ja", { mode: "navigate" });
  assert.equal(rootWs.waitedCount, 0);
  assert.equal(harness.store.get("sr-mini-newver123456").get("/").body, "<!doctype html>shell");
});

test("SW interrupted v2 update rejects, deletes partial v2 cache, and keeps v1 intact offline", async () => {
  const sharedStore = new Map();
  let mode = "v1";

  const serverFetch = async (req) => {
    if (mode === "offline") throw new TypeError("Failed to fetch");
    const u = new URL(req.url);
    if (mode === "v1") {
      if (u.pathname === "/") {
        return makeResponse('<!doctype html><script src="/assets/index-v1.js"></script>', {
          contentType: "text/html; charset=utf-8",
        });
      }
      if (u.pathname === "/assets/index-v1.js") {
        return makeResponse("console.log('v1');", { contentType: "application/javascript" });
      }
      if (u.pathname === "/favicon.svg") {
        return makeResponse("<svg>v1</svg>", { contentType: "image/svg+xml" });
      }
    }
    if (mode === "v2-broken") {
      if (u.pathname === "/") {
        return makeResponse('<!doctype html><script src="/assets/index-v2.js"></script>', {
          contentType: "text/html; charset=utf-8",
        });
      }
      if (u.pathname === "/assets/index-v2.js") {
        return makeResponse("Service Unavailable", { status: 503, contentType: "text/plain" });
      }
      if (u.pathname === "/favicon.svg") {
        return makeResponse("<svg>v2</svg>", { contentType: "image/svg+xml" });
      }
    }
    return makeResponse("Not Found", { status: 404, contentType: "text/plain" });
  };

  const swV1 = createSwHarness({
    version: "v10000000000",
    precacheUrls: ["/", "/assets/index-v1.js", "/favicon.svg"],
    sharedStore,
    fetchImpl: serverFetch,
  });

  await swV1.dispatchLifecycle("install");
  await swV1.dispatchLifecycle("activate");
  assert.equal(swV1.skipWaitingCalled, true);
  assert.equal(swV1.claimCalled, true);

  // Server switches to v2 HTML with broken JS asset.
  mode = "v2-broken";

  // Active v1 SW continues serving intact v1 "/" without overwriting it with v2 HTML.
  const v1NavDuringBrokenDeploy = await swV1.dispatchFetch("/?lang=en", { mode: "navigate" });
  assert.equal(v1NavDuringBrokenDeploy.res.body, '<!doctype html><script src="/assets/index-v1.js"></script>');
  assert.equal(sharedStore.get("sr-mini-v10000000000").get("/").body, '<!doctype html><script src="/assets/index-v1.js"></script>');

  // Candidate v2 SW fails to install and deletes its partial cache.
  const swV2 = createSwHarness({
    version: "v20000000000",
    precacheUrls: ["/", "/assets/index-v2.js", "/favicon.svg"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await assert.rejects(() => swV2.dispatchLifecycle("install"));
  assert.equal(swV2.skipWaitingCalled, false);
  assert.equal(sharedStore.has("sr-mini-v20000000000"), false);
  assert.equal(sharedStore.has("sr-mini-v10000000000"), true);

  // Offline reload still serves matching v1 "/" and v1 JS.
  mode = "offline";
  const offlineHtml = await swV1.dispatchFetch("/", { mode: "navigate" });
  const offlineJs = await swV1.dispatchFetch("/assets/index-v1.js", { mode: "no-cors" });
  assert.equal(offlineHtml.res.body, '<!doctype html><script src="/assets/index-v1.js"></script>');
  assert.equal(offlineJs.res.body, "console.log('v1');");
});

test("SW full v2 upgrade installs atomically, activates, deletes v1 cache, and serves v2 offline", async () => {
  const sharedStore = new Map();
  let mode = "v1";

  const serverFetch = async (req) => {
    if (mode === "offline") throw new TypeError("Failed to fetch");
    const u = new URL(req.url);
    if (u.pathname === "/") {
      const ver = mode === "v2" ? "v2" : "v1";
      return makeResponse(`<!doctype html><script src="/assets/index-${ver}.js"></script>`, {
        contentType: "text/html; charset=utf-8",
      });
    }
    if (u.pathname === "/assets/index-v1.js") {
      return makeResponse("console.log('v1');", { contentType: "application/javascript" });
    }
    if (u.pathname === "/assets/index-v2.js") {
      return makeResponse("console.log('v2');", { contentType: "application/javascript" });
    }
    if (u.pathname === "/favicon.svg") {
      return makeResponse(`<svg>${mode}</svg>`, { contentType: "image/svg+xml" });
    }
    return makeResponse("Not Found", { status: 404, contentType: "text/plain" });
  };

  const swV1 = createSwHarness({
    version: "v10000000000",
    precacheUrls: ["/", "/assets/index-v1.js", "/favicon.svg"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await swV1.dispatchLifecycle("install");
  await swV1.dispatchLifecycle("activate");
  assert.equal(sharedStore.has("sr-mini-v10000000000"), true);

  mode = "v2";
  const swV2 = createSwHarness({
    version: "v20000000000",
    precacheUrls: ["/", "/assets/index-v2.js", "/favicon.svg"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await swV2.dispatchLifecycle("install");
  assert.equal(swV2.skipWaitingCalled, true);
  await swV2.dispatchLifecycle("activate");
  assert.equal(swV2.claimCalled, true);
  assert.equal(sharedStore.has("sr-mini-v10000000000"), false);
  assert.equal(sharedStore.has("sr-mini-v20000000000"), true);

  mode = "offline";
  const offlineHtml = await swV2.dispatchFetch("/", { mode: "navigate" });
  const offlineJs = await swV2.dispatchFetch("/assets/index-v2.js", { mode: "no-cors" });
  assert.equal(offlineHtml.res.body, '<!doctype html><script src="/assets/index-v2.js"></script>');
  assert.equal(offlineJs.res.body, "console.log('v2');");
});

test("extractHtmlAssetRefs and extractBuildVersion parse real tags and ignore comments/data attrs", () => {
  const html = `<!doctype html>
<html>
  <head>
    <!-- <script src="/assets/commented-old.js"></script> -->
    <!-- <meta name="sr-mini-build" content="commented" /> -->
    <meta name="sr-mini-build" content="build-b-002" />
    <link rel="icon" type="image/svg+xml" href="./favicon.svg" />
    <link rel="stylesheet" crossorigin href='./assets/index-B.css'>
    <link rel="modulepreload" href=assets/chunk-B.js>
    <script type="module" data-src="/assets/ignored.js" crossorigin src="/assets/index-B.js"></script>
    <script type="module" src="/assets/index-B.js"></script>
  </head>
</html>`;
  assert.deepEqual(extractHtmlAssetRefs(html), [
    "/assets/index-B.css",
    "/assets/chunk-B.js",
    "/assets/index-B.js",
  ]);
  assert.equal(extractBuildVersion(html), "build-b-002");
  assert.equal(extractBuildVersion("<!doctype html><html></html>"), null);
});

test("SW aborts v2 split-brain install when / returns stale v1 HTML and preserves v1 offline", async () => {
  const sharedStore = new Map();
  let mode = "v1";
  const v2AssetRequests = [];

  const htmlA = '<!doctype html><link rel="stylesheet" href="/assets/index-A.css"><script type="module" src="/assets/index-A.js"></script>';
  const htmlB = '<!doctype html><link rel="stylesheet" href="/assets/index-B.css"><script type="module" src="/assets/index-B.js"></script>';

  const serverFetch = async (req) => {
    if (mode === "offline") throw new TypeError("Failed to fetch");
    const u = new URL(req.url);
    if (mode === "v1") {
      if (u.pathname === "/") return makeResponse(htmlA, { contentType: "text/html; charset=utf-8" });
      if (u.pathname === "/assets/index-A.js") return makeResponse("/*A*/", { contentType: "application/javascript" });
      if (u.pathname === "/assets/index-A.css") return makeResponse("/*A-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>A</svg>", { contentType: "image/svg+xml" });
    }
    if (mode === "split-brain-stale-html") {
      // Stale HTML A returned 200 while new B assets are all 200.
      if (u.pathname === "/") return makeResponse(htmlA, { contentType: "text/html; charset=utf-8" });
      if (u.pathname.startsWith("/assets/index-B.")) v2AssetRequests.push(u.pathname);
      if (u.pathname === "/assets/index-B.js") return makeResponse("/*B*/", { contentType: "application/javascript" });
      if (u.pathname === "/assets/index-B.css") return makeResponse("/*B-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>B</svg>", { contentType: "image/svg+xml" });
    }
    if (mode === "split-brain-hybrid-html") {
      const hybrid = htmlB + '<script src="/assets/index-A.js"></script>';
      if (u.pathname === "/") return makeResponse(hybrid, { contentType: "text/html; charset=utf-8" });
      if (u.pathname === "/assets/index-B.js") return makeResponse("/*B*/", { contentType: "application/javascript" });
      if (u.pathname === "/assets/index-B.css") return makeResponse("/*B-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>B</svg>", { contentType: "image/svg+xml" });
    }
    return makeResponse("Not Found", { status: 404, contentType: "text/plain" });
  };

  const swA = createSwHarness({
    version: "splitver-a01",
    precacheUrls: ["/", "/assets/index-A.css", "/assets/index-A.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-A.css", "/assets/index-A.js"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await swA.dispatchLifecycle("install");
  await swA.dispatchLifecycle("activate");

  mode = "split-brain-stale-html";
  const swB = createSwHarness({
    version: "splitver-b02",
    precacheUrls: ["/", "/assets/index-B.css", "/assets/index-B.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-B.css", "/assets/index-B.js"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await assert.rejects(() => swB.dispatchLifecycle("install"), /does not match SW asset manifest/);
  assert.equal(swB.skipWaitingCalled, false);
  assert.deepEqual(v2AssetRequests, [], "SW must abort on mismatched / before downloading new assets");
  assert.equal(sharedStore.has("sr-mini-splitver-b02"), false);
  assert.equal(sharedStore.has("sr-mini-splitver-a01"), true);

  mode = "split-brain-hybrid-html";
  const swBHybrid = createSwHarness({
    version: "splitver-b02",
    precacheUrls: ["/", "/assets/index-B.css", "/assets/index-B.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-B.css", "/assets/index-B.js"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await assert.rejects(() => swBHybrid.dispatchLifecycle("install"), /does not match SW asset manifest/);
  assert.equal(sharedStore.has("sr-mini-splitver-b02"), false);

  mode = "offline";
  const offlineHtml = await swA.dispatchFetch("/", { mode: "navigate" });
  const offlineJs = await swA.dispatchFetch("/assets/index-A.js", { mode: "no-cors" });
  const offlineCss = await swA.dispatchFetch("/assets/index-A.css", { mode: "no-cors" });
  assert.equal(offlineHtml.res.body, htmlA);
  assert.equal(offlineJs.res.body, "/*A*/");
  assert.equal(offlineCss.res.body, "/*A-css*/");
});

test("SW enforces REQUIRED_BUILD_VERSION when embedded in HTML", async () => {
  const sharedStore = new Map();
  const sw = createSwHarness({
    version: "buildver0001",
    precacheUrls: ["/", "/assets/index-v2.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-v2.js"],
    requiredBuildVersion: "2026.12.30-b",
    sharedStore,
    fetchImpl: async (req) => {
      const u = new URL(req.url);
      if (u.pathname === "/") {
        return makeResponse(
          '<!doctype html><meta name="sr-mini-build" content="2026.12.30-a"><script src="/assets/index-v2.js"></script>',
          { contentType: "text/html; charset=utf-8" },
        );
      }
      if (u.pathname === "/assets/index-v2.js") return makeResponse("/*v2*/", { contentType: "application/javascript" });
      return makeResponse("<svg/>", { contentType: "image/svg+xml" });
    },
  });
  await assert.rejects(() => sw.dispatchLifecycle("install"), /does not match SW asset manifest/);
  assert.equal(sw.skipWaitingCalled, false);
  assert.equal(sharedStore.has("sr-mini-buildver0001"), false);
});

test("SW normal A→B update with relative ./assets/ refs succeeds and boots offline", async () => {
  const sharedStore = new Map();
  let mode = "v1";
  const htmlV1 = '<!doctype html><link rel="stylesheet" href="./assets/index-v1.css"><script type="module" src="./assets/index-v1.js"></script>';
  const htmlV2 = '<!doctype html><link rel="stylesheet" href="./assets/index-v2.css"><script type="module" src="./assets/index-v2.js"></script>';

  const serverFetch = async (req) => {
    if (mode === "offline") throw new TypeError("Failed to fetch");
    const u = new URL(req.url);
    if (u.pathname === "/") return makeResponse(mode === "v2" ? htmlV2 : htmlV1, { contentType: "text/html; charset=utf-8" });
    if (u.pathname.endsWith(".js")) return makeResponse(`/*${mode}*/`, { contentType: "application/javascript" });
    if (u.pathname.endsWith(".css")) return makeResponse(`/*${mode}-css*/`, { contentType: "text/css" });
    return makeResponse(`<svg>${mode}</svg>`, { contentType: "image/svg+xml" });
  };

  const swV1 = createSwHarness({
    version: "relver-v1000",
    precacheUrls: ["/", "/assets/index-v1.css", "/assets/index-v1.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-v1.css", "/assets/index-v1.js"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await swV1.dispatchLifecycle("install");
  await swV1.dispatchLifecycle("activate");

  mode = "v2";
  const swV2 = createSwHarness({
    version: "relver-v2000",
    precacheUrls: ["/", "/assets/index-v2.css", "/assets/index-v2.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-v2.css", "/assets/index-v2.js"],
    sharedStore,
    fetchImpl: serverFetch,
  });
  await swV2.dispatchLifecycle("install");
  assert.equal(swV2.skipWaitingCalled, true);
  await swV2.dispatchLifecycle("activate");
  assert.equal(sharedStore.has("sr-mini-relver-v1000"), false);
  assert.equal(sharedStore.has("sr-mini-relver-v2000"), true);

  mode = "offline";
  assert.equal((await swV2.dispatchFetch("/", { mode: "navigate" })).res.body, htmlV2);
  assert.equal((await swV2.dispatchFetch("/assets/index-v2.js", { mode: "no-cors" })).res.body, "/*v2*/");
  assert.equal((await swV2.dispatchFetch("/assets/index-v2.css", { mode: "no-cors" })).res.body, "/*v2-css*/");
});

test("stampBuildVersion is idempotent and embeds a non-null extractable sr-mini-build tag", () => {
  const rawHtml = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Test</title>
  </head>
  <body><script type="module" src="/assets/index-a.js"></script></body>
</html>`;
  const once = stampBuildVersion(rawHtml, "build123456a");
  const twice = stampBuildVersion(once, "build123456a");
  assert.equal(twice, once, "stampBuildVersion must be idempotent across repeated runs");
  assert.equal(extractBuildVersion(once), "build123456a");
  assert.equal(stripBuildVersionMeta(once), rawHtml);

  const restamped = stampBuildVersion(once, "build999999b");
  assert.equal(extractBuildVersion(restamped), "build999999b");
  assert.equal((restamped.match(/name="sr-mini-build"/g) ?? []).length, 1);

  assert.throws(() => stampBuildVersion("<html><body>no head</body></html>", "abc123"), /missing <\/head>/);
  assert.throws(() => stampBuildVersion("<html><!-- </head> --><body>only commented head</body></html>", "abc123"), /missing <\/head>/);
  assert.throws(() => stampBuildVersion(rawHtml, "   "), /non-empty/);
});

test("stripBuildVersionMeta and stampBuildVersion skip HTML comments and respect real attribute boundaries", () => {
  const trickyHtml = `<!doctype html>
<html>
  <head>
    <!-- <meta name="sr-mini-build" content="commented-1"> -->
    <!-- <meta name="sr-mini-build" content="commented-no-gt" -->
    <!-- </head> -->
    <meta data-name="sr-mini-build" content="keep-data-name" />
    <meta name="description" content="name=sr-mini-build should stay" />
    <META NAME=" sr-mini-build " CONTENT="old-spaced" />
    <meta name='sr-mini-build' content='old-single'>
    <meta name=sr-mini-build content=old-unquoted>
  </head>
  <body><script type="module" src="/assets/index-a.js"></script></body>
</html>`;

  const stamped = stampBuildVersion(trickyHtml, "new-ver-777");
  assert.equal(extractBuildVersion(stamped), "new-ver-777");
  assert.equal(stampBuildVersion(stamped, "new-ver-777"), stamped, "tricky HTML stamping must be idempotent");
  assert.ok(stamped.includes('<!-- <meta name="sr-mini-build" content="commented-1"> -->'), "must preserve commented meta");
  assert.ok(stamped.includes('<!-- <meta name="sr-mini-build" content="commented-no-gt" -->'), "must not eat comment terminator");
  assert.ok(stamped.includes("<!-- </head> -->"), "must preserve commented </head>");
  assert.ok(stamped.includes('<meta data-name="sr-mini-build" content="keep-data-name" />'), "must preserve data-name attr");
  assert.ok(stamped.includes('<meta name="description" content="name=sr-mini-build should stay" />'), "must preserve description content");
  assert.equal(stamped.includes("old-spaced"), false, "must strip spaced uppercase meta");
  assert.equal(stamped.includes("old-single"), false, "must strip single-quoted meta");
  assert.equal(stamped.includes("old-unquoted"), false, "must strip unquoted meta");
});

test("SW rejects mismatched build version in both upgrade and rollback even when asset filenames are identical", async () => {
  const sharedStore = new Map();
  const baseHtml =
    '<!doctype html><html><head><link rel="stylesheet" href="/assets/index-same.css"></head><body><script type="module" src="/assets/index-same.js"></script></body></html>';
  const htmlA = stampBuildVersion(baseHtml, "ver-a-000001");
  const htmlB = stampBuildVersion(baseHtml, "ver-b-000002");

  let servedHtml = htmlA;
  const serverFetch = async (req) => {
    const u = new URL(req.url);
    if (u.pathname === "/") return makeResponse(servedHtml, { contentType: "text/html; charset=utf-8" });
    if (u.pathname === "/assets/index-same.js") return makeResponse("/*same*/", { contentType: "application/javascript" });
    if (u.pathname === "/assets/index-same.css") return makeResponse("/*same-css*/", { contentType: "text/css" });
    if (u.pathname === "/favicon.svg") return makeResponse("<svg/>", { contentType: "image/svg+xml" });
    return makeResponse("Not Found", { status: 404, contentType: "text/plain" });
  };

  const swA = createSwHarness({
    version: "samever-a001",
    precacheUrls: ["/", "/assets/index-same.css", "/assets/index-same.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-same.css", "/assets/index-same.js"],
    requiredBuildVersion: "ver-a-000001",
    sharedStore,
    fetchImpl: serverFetch,
  });
  await swA.dispatchLifecycle("install");
  await swA.dispatchLifecycle("activate");

  // Upgrade with identical asset names but stale HTML build version A -> must reject.
  const swB = createSwHarness({
    version: "samever-b002",
    precacheUrls: ["/", "/assets/index-same.css", "/assets/index-same.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-same.css", "/assets/index-same.js"],
    requiredBuildVersion: "ver-b-000002",
    sharedStore,
    fetchImpl: serverFetch,
  });
  await assert.rejects(() => swB.dispatchLifecycle("install"), /does not match SW asset manifest/);
  assert.equal(sharedStore.has("sr-mini-samever-b002"), false);
  assert.equal(sharedStore.has("sr-mini-samever-a001"), true);

  // Synchronized upgrade to B succeeds.
  servedHtml = htmlB;
  const swB2 = createSwHarness({
    version: "samever-b002",
    precacheUrls: ["/", "/assets/index-same.css", "/assets/index-same.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-same.css", "/assets/index-same.js"],
    requiredBuildVersion: "ver-b-000002",
    sharedStore,
    fetchImpl: serverFetch,
  });
  await swB2.dispatchLifecycle("install");
  await swB2.dispatchLifecycle("activate");
  assert.equal(sharedStore.has("sr-mini-samever-b002"), true);
  assert.equal(sharedStore.has("sr-mini-samever-a001"), false);

  // Rollback SW A while server still serves HTML B -> must reject and preserve B.
  const swARollbackSplit = createSwHarness({
    version: "samever-a001",
    precacheUrls: ["/", "/assets/index-same.css", "/assets/index-same.js", "/favicon.svg"],
    requiredHtmlRefs: ["/assets/index-same.css", "/assets/index-same.js"],
    requiredBuildVersion: "ver-a-000001",
    sharedStore,
    fetchImpl: serverFetch,
  });
  await assert.rejects(() => swARollbackSplit.dispatchLifecycle("install"), /does not match SW asset manifest/);
  assert.equal(sharedStore.has("sr-mini-samever-b002"), true);
  assert.equal(sharedStore.has("sr-mini-samever-a001"), false);
});

test("SW preserves coherent offline boot across interrupted JS 503, HTML-first rollout, and split/sync rollback", async () => {
  const sharedStore = new Map();
  let mode = "A";

  const htmlA = stampBuildVersion(
    '<!doctype html><html><head><link rel="stylesheet" href="/assets/index-A.css"></head><body><script type="module" src="/assets/index-A.js"></script></body></html>',
    "build-a-1001",
  );
  const htmlB = stampBuildVersion(
    '<!doctype html><html><head><link rel="stylesheet" href="/assets/index-B.css"></head><body><script type="module" src="/assets/index-B.js"></script></body></html>',
    "build-b-2002",
  );

  const serverFetch = async (req) => {
    if (mode === "offline") throw new TypeError("Failed to fetch");
    const u = new URL(req.url);
    if (mode === "A") {
      if (u.pathname === "/") return makeResponse(htmlA, { contentType: "text/html; charset=utf-8" });
      if (u.pathname === "/assets/index-A.js") return makeResponse("/*A*/", { contentType: "application/javascript" });
      if (u.pathname === "/assets/index-A.css") return makeResponse("/*A-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>A</svg>", { contentType: "image/svg+xml" });
    }
    if (mode === "B-js-503") {
      if (u.pathname === "/") return makeResponse(htmlB, { contentType: "text/html; charset=utf-8" });
      if (u.pathname === "/assets/index-B.js") return makeResponse("unavailable", { status: 503, contentType: "text/plain" });
      if (u.pathname === "/assets/index-B.css") return makeResponse("/*B-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>B</svg>", { contentType: "image/svg+xml" });
    }
    if (mode === "B-html-first") {
      if (u.pathname === "/") return makeResponse(htmlB, { contentType: "text/html; charset=utf-8" });
      if (u.pathname === "/assets/index-A.js") return makeResponse("/*A*/", { contentType: "application/javascript" });
      if (u.pathname === "/assets/index-A.css") return makeResponse("/*A-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>A</svg>", { contentType: "image/svg+xml" });
    }
    if (mode === "B") {
      if (u.pathname === "/") return makeResponse(htmlB, { contentType: "text/html; charset=utf-8" });
      if (u.pathname === "/assets/index-B.js") return makeResponse("/*B*/", { contentType: "application/javascript" });
      if (u.pathname === "/assets/index-B.css") return makeResponse("/*B-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>B</svg>", { contentType: "image/svg+xml" });
    }
    if (mode === "A-rollback-split-brain") {
      if (u.pathname === "/") return makeResponse(htmlB, { contentType: "text/html; charset=utf-8" });
      if (u.pathname === "/assets/index-A.js") return makeResponse("/*A*/", { contentType: "application/javascript" });
      if (u.pathname === "/assets/index-A.css") return makeResponse("/*A-css*/", { contentType: "text/css" });
      if (u.pathname === "/favicon.svg") return makeResponse("<svg>A</svg>", { contentType: "image/svg+xml" });
    }
    return makeResponse("Not Found", { status: 404, contentType: "text/plain" });
  };

  const makeSwA = () =>
    createSwHarness({
      version: "rollver-a101",
      precacheUrls: ["/", "/assets/index-A.css", "/assets/index-A.js", "/favicon.svg"],
      requiredHtmlRefs: ["/assets/index-A.css", "/assets/index-A.js"],
      requiredBuildVersion: "build-a-1001",
      sharedStore,
      fetchImpl: serverFetch,
    });
  const makeSwB = () =>
    createSwHarness({
      version: "rollver-b202",
      precacheUrls: ["/", "/assets/index-B.css", "/assets/index-B.js", "/favicon.svg"],
      requiredHtmlRefs: ["/assets/index-B.css", "/assets/index-B.js"],
      requiredBuildVersion: "build-b-2002",
      sharedStore,
      fetchImpl: serverFetch,
    });

  // Install & activate A.
  const swA = makeSwA();
  await swA.dispatchLifecycle("install");
  await swA.dispatchLifecycle("activate");

  // 1) Interrupted JS download (503) during B install -> aborts & deletes B cache, A boots offline.
  mode = "B-js-503";
  const swBInterrupted = makeSwB();
  await assert.rejects(() => swBInterrupted.dispatchLifecycle("install"), /Invalid precache response/);
  assert.equal(swBInterrupted.skipWaitingCalled, false);
  assert.equal(sharedStore.has("sr-mini-rollver-b202"), false);
  assert.equal(sharedStore.has("sr-mini-rollver-a101"), true);

  // 2) HTML-first partial rollout while SW A is active -> navigate serves cached A HTML without overwriting cache.
  mode = "B-html-first";
  const navDuringPartial = await swA.dispatchFetch("/", { mode: "navigate" });
  assert.equal(navDuringPartial.res.body, htmlA);

  mode = "offline";
  assert.equal((await swA.dispatchFetch("/", { mode: "navigate" })).res.body, htmlA);
  assert.equal((await swA.dispatchFetch("/assets/index-A.js", { mode: "no-cors" })).res.body, "/*A*/");

  // 3) Full upgrade to B succeeds.
  mode = "B";
  const swB = makeSwB();
  await swB.dispatchLifecycle("install");
  await swB.dispatchLifecycle("activate");
  assert.equal(sharedStore.has("sr-mini-rollver-a101"), false);
  assert.equal(sharedStore.has("sr-mini-rollver-b202"), true);

  // 4) Split-brain rollback (SW A served while / is still HTML B) -> aborts, B remains offline-playable.
  mode = "A-rollback-split-brain";
  const swARollbackBad = makeSwA();
  await assert.rejects(() => swARollbackBad.dispatchLifecycle("install"), /does not match SW asset manifest/);
  assert.equal(sharedStore.has("sr-mini-rollver-a101"), false);
  assert.equal(sharedStore.has("sr-mini-rollver-b202"), true);
  mode = "offline";
  assert.equal((await swB.dispatchFetch("/", { mode: "navigate" })).res.body, htmlB);
  assert.equal((await swB.dispatchFetch("/assets/index-B.js", { mode: "no-cors" })).res.body, "/*B*/");

  // 5) Synchronized rollback to A succeeds and boots A offline cleanly.
  mode = "A";
  const swARollbackGood = makeSwA();
  await swARollbackGood.dispatchLifecycle("install");
  await swARollbackGood.dispatchLifecycle("activate");
  assert.equal(sharedStore.has("sr-mini-rollver-b202"), false);
  assert.equal(sharedStore.has("sr-mini-rollver-a101"), true);
  mode = "offline";
  assert.equal((await swARollbackGood.dispatchFetch("/", { mode: "navigate" })).res.body, htmlA);
  assert.equal((await swARollbackGood.dispatchFetch("/assets/index-A.js", { mode: "no-cors" })).res.body, "/*A*/");
});
