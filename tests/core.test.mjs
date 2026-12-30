import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
const module = await build({
  entryPoints: ["src/core.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const {
  backupLimit,
  setHostAccess,
  fresh,
  validate,
  resolved,
  change,
  origin,
  profile,
  shape,
  flat,
  locale,
  preferred,
  pattern,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(module.outputFiles[0].contents).toString("base64")
);
test("maximum site and exclusion lists fit the import limit", () => {
  const settings = fresh();
  for (let i = 0; i < 512; i++) {
    const host =
      "https://" +
      ("a".repeat(60) + ".").repeat(3) +
      "b".repeat(55) +
      i +
      ".com";
    settings.sites[host] = { speed: 1.25, volume: 0.45 };
    settings.excluded.push(host);
  }
  const data = JSON.stringify(validate(settings), null, 2);
  assert.ok(
    Buffer.byteLength(data) > 262144 && Buffer.byteLength(data) <= backupLimit,
  );
  assert.deepEqual(validate(JSON.parse(data)), settings);
});
const site = "https://example.org",
  p = { speed: 1.5, volume: 0.4 };
test("fresh install leaves native properties alone", () =>
  assert.equal(resolved(fresh(), site), null));
test("local profile > global, exclusion wins, clearing restores fallback", () => {
  let s = change(fresh(), "defaults", p, "");
  s = change(s, "site", { speed: 2, volume: 0 }, site);
  assert.equal(resolved(s, site).speed, 2);
  s = change(s, "exclude", true, site);
  assert.equal(resolved(s, site), null);
  s = change(s, "exclude", false, site);
  s = change(s, "site", null, site);
  assert.deepEqual(resolved(s, site), p);
});
test("bounded, finite ranges, backup is atomic", () => {
  const s = fresh();
  for (const invalid of [NaN, Infinity, "1", 0, 4.01])
    assert.equal(profile({ ...p, speed: invalid }), false);
  for (const invalid of [
    null,
    [],
    {},
    { ...s, version: 2 },
    { ...s, sites: JSON.parse('{"__proto__":{"speed":1,"volume":0}}') },
    { ...s, excluded: Array(513).fill(site) },
    { ...s, shortcuts: "yes" },
  ])
    assert.throws(() => change(s, "import", invalid, ""));
  assert.deepEqual(s, fresh());
  assert.equal(shape(flat), true);
  assert.equal(shape({ ...flat, gain: 6 }), true);
  assert.equal(shape({ ...flat, gain: 6.1 }), false);
  assert.equal(shape({ ...flat, mid: 13 }), false);
});
test("origin validation and permission pattern respect scheme, host and ports", () => {
  for (const v of [
    "chrome://settings",
    "file:///C:/a",
    "https://a/b",
    "https://x@y",
    "null",
    "__proto__",
  ])
    assert.equal(origin(v), false);
  assert.equal(pattern("http://localhost:1234"), "http://localhost/*");
});
test("v1 roundtrip and reset", () => {
  const s = change(fresh(), "site", p, site);
  assert.deepEqual(validate(JSON.parse(JSON.stringify(s))), s);
  assert.deepEqual(change(s, "reset", 0, ""), fresh());
});
test("language fallback and play-first priority", () => {
  assert.equal(locale(fresh(), "vi-VN"), "vi");
  assert.equal(locale(fresh(), "de"), "en");
  assert.ok(
    preferred(
      { playing: true, recent: 1, area: 0 },
      { playing: false, recent: 2, area: 100 },
    ) < 0,
  );
});

test("optional host permission refusal, API denial and revocation", async () => {
  const calls = [];
  const permissions = {
    request: async (grant) => {
      calls.push(grant);
      return false;
    },
    remove: async (grant) => {
      calls.push(grant);
      return true;
    },
  };
  assert.equal(
    await setHostAccess("https://example.org:8080", true, permissions),
    false,
  );
  assert.equal(
    await setHostAccess("https://example.org:8080", false, permissions),
    true,
  );
  assert.deepEqual(calls, [
    { origins: ["https://example.org/*"] },
    { origins: ["https://example.org/*"] },
  ]);
  permissions.request = async () => {
    throw Error("denied");
  };
  assert.equal(
    await setHostAccess("https://example.org", true, permissions),
    false,
  );
});
