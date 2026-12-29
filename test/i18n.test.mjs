import assert from "node:assert/strict";
import test from "node:test";
import { STAGES } from "../src/engine/index.ts";
import { LOCALES, MESSAGES, detectInitialLocale } from "../src/i18n/messages.ts";

function collectKeys(obj, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out.push(...collectKeys(v, full));
    } else {
      assert.equal(typeof v, "string", `Expected string at ${full}`);
      assert.ok(v.trim().length > 0, `Empty translation string at ${full}`);
      out.push(full);
    }
  }
  return out;
}

test("All 4 locales share exact key parity with zh-TW and cover all 8 stages", () => {
  const canonical = collectKeys(MESSAGES["zh-TW"]);
  for (const loc of LOCALES) {
    const keys = collectKeys(MESSAGES[loc]);
    assert.deepEqual(keys, canonical, `Locale ${loc} key mismatch`);
    for (const stage of STAGES) {
      assert.ok(MESSAGES[loc].stages[stage.id]?.name, `Missing stage name ${loc}:${stage.id}`);
      assert.ok(MESSAGES[loc].stages[stage.id]?.clue, `Missing stage clue ${loc}:${stage.id}`);
    }
  }
});

test("detectInitialLocale respects query string, navigator language, and defaults to zh-TW", () => {
  assert.equal(detectInitialLocale("?lang=ja", "en-US"), "ja");
  assert.equal(detectInitialLocale("?lang=zh-CN", "en-US"), "zh-CN");
  assert.equal(detectInitialLocale("?lang=en", "zh-TW"), "en");
  assert.equal(detectInitialLocale("", "zh-Hans-CN"), "zh-CN");
  assert.equal(detectInitialLocale("", "ja-JP"), "ja");
  assert.equal(detectInitialLocale("", "en-GB"), "en");
  assert.equal(detectInitialLocale("", "fr-FR"), "zh-TW");
});
