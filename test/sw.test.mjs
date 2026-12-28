import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { buildSwSource } from "../scripts/generate-sw.mjs";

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
    clone() {
      return makeResponse(body, { status, contentType, type, redirected });
    },
  };
}

function createSwHarness({ initialCaches = {}, fetchImpl } = {}) {
  const store = new Map();
  for (const [name, entries] of Object.entries(initialCaches)) {
    const map = new Map();
    for (const [k, v] of Object.entries(entries)) map.set(k, v);
    store.set(name, map);
  }

  const normalizeKey = (reqOrUrl) => {
    const raw = typeof reqOrUrl === "string" ? reqOrUrl : reqOrUrl.url;
    const u = new URL(raw, ORIGIN);
    return u.origin === ORIGIN ? `${u.pathname}${u.search}` : u.toString();
  };

  const makeCacheObj = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const map = store.get(name);
    return {
      async addAll(urls) {
        for (const u of urls) {
          const res = await fetchImpl({ url: new URL(u, ORIGIN).toString(), method: "GET", mode: "cors" });
          map.set(normalizeKey(u), res);
        }
      },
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

  const src = buildSwSource("newver123456", ["/", "/favicon.svg"]);
  vm.runInNewContext(src, {
    self,
    caches,
    fetch: fetchImpl,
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
  const harness = createSwHarness({
    initialCaches: {
      "sr-mini-old000000000": { "/": poisonedHtml },
    },
    fetchImpl: async (req) => {
      if (req.url.endsWith(".svg")) return makeResponse("<svg/>", { contentType: "image/svg+xml" });
      return freshHtml.clone();
    },
  });

  await harness.dispatchLifecycle("install");
  assert.equal(harness.skipWaitingCalled, true);
  await harness.dispatchLifecycle("activate");
  assert.equal(harness.claimCalled, true);
  assert.equal(harness.store.has("sr-mini-old000000000"), false);
  assert.equal(harness.store.has("sr-mini-newver123456"), true);
});

test("SW never overwrites / cache for non-shell or redirected /index.html navigations", async () => {
  let online = true;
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
      return freshHtml.clone();
    },
  });

  await harness.dispatchLifecycle("install");
  await harness.dispatchLifecycle("activate");

  const svgNav = await harness.dispatchFetch("/favicon.svg", { mode: "navigate" });
  assert.equal(svgNav.res.headers.get("content-type"), "image/svg+xml");
  assert.equal(svgNav.waitedCount, 0);

  const idxNav = await harness.dispatchFetch("/index.html", { mode: "navigate" });
  assert.equal(idxNav.res.redirected, true);
  assert.equal(idxNav.waitedCount, 0);

  const enNav = await harness.dispatchFetch("/?lang=en", { mode: "navigate" });
  assert.equal(enNav.res.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(enNav.waitedCount, 1);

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
  assert.equal(rootWs.waitedCount, 1);
  assert.equal(harness.store.get("sr-mini-newver123456").get("/").body, "<!doctype html>shell");
});
