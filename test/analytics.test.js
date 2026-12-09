"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const analytics = require("../assets/analytics.js");

const goat = { provider: "goatcounter", siteId: "ajferguson" };
const umami = { provider: "umami", siteId: "123e4567-e89b-12d3-a456-426614174000" };
const here = { path: "/now/", hostname: "aj-ferguson.com" };

test("the shipped config does not enable GoatCounter", () => {
  assert.deepEqual(analytics.config, { provider: null, siteId: null });
  const off = analytics.countSettings(analytics.config, {}, here);
  assert.equal(off.no_onload, true);
  assert.equal(off.endpoint, undefined);
  assert.equal(analytics.countSettings({ provider: "goatcounter", siteId: "" }, {}, here).endpoint, undefined);
  assert.equal(analytics.countSettings({ provider: "goatcounter", siteId: "https://evil.test" }, {}, here).endpoint, undefined);
  assert.equal(analytics.countSettings({ provider: "plausible", siteId: "ajferguson" }, {}, here).endpoint, undefined);
  assert.equal(analytics.requestFor(analytics.config, { name: "scroll", props: { depth: 25, path: "/now/" } }, here, {}), null);
});

test("Do Not Track and Global Privacy Control turn counting off", () => {
  assert.equal(analytics.countSettings(goat, { doNotTrack: "1" }, here).no_onload, true);
  assert.equal(analytics.countSettings(goat, { doNotTrack: "yes" }, here).no_onload, true);
  assert.equal(analytics.countSettings(goat, { globalPrivacyControl: true }, here).endpoint, undefined);
  assert.equal(analytics.countSettings(goat, analytics.signalsFrom({ doNotTrack: "1" }, { search: "" }, null), here).no_onload, true);
  assert.equal(analytics.countSettings(goat, analytics.signalsFrom({ globalPrivacyControl: true }, { search: "" }, null), here).no_onload, true);
  assert.equal(analytics.countSettings(goat, analytics.signalsFrom({ doNotTrack: "0" }, { search: "" }, null), here).endpoint, "https://ajferguson.goatcounter.com/count");
  assert.equal(analytics.signalsFrom({}, { search: "?analytics=0" }, null).optOut, true);
  assert.equal(analytics.countSettings(goat, { optOut: true }, here).no_onload, true);
});

test("event paths are the names a GoatCounter dashboard can parse", () => {
  const cases = [
    [["scroll", { depth: 25, path: "/now/" }], "scroll-25:/now/"],
    [["scroll", { depth: 50, path: "/now/" }], "scroll-50:/now/"],
    [["scroll", { depth: 75, path: "/now/" }], "scroll-75:/now/"],
    [["scroll", { depth: 100, path: "/now/" }], "scroll-100:/now/"],
    [["read", { path: "/now/2026/12/08/house-rules/" }], "read:/now/2026/12/08/house-rules/"],
    [["engaged", { seconds: 30, path: "/" }], "engaged-30:/"],
    [["engaged", { seconds: 60, path: "/" }], "engaged-60:/"],
    [["engaged", { seconds: 120, path: "/" }], "engaged-120:/"],
    [["engaged", { seconds: 300, path: "/" }], "engaged-300:/"],
    [["outbound", { host: "www.linkedin.com" }], "out:www.linkedin.com"],
    [["rss", { path: "/now/" }], "rss:/now/"],
    [["nav", { to: "/now/2026/12/08/house-rules/" }], "nav:/now/2026/12/08/house-rules/"],
    [["404", { path: "/missing" }], "404:/missing"]
  ];
  for (const entry of cases) {
    assert.equal(analytics.eventPath(entry[0][0], entry[0][1]), entry[1], entry[1]);
  }
  assert.equal(analytics.eventPath("scroll", { depth: 10, path: "/" }), "");
  assert.equal(analytics.eventPath("engaged", { seconds: 10, path: "/" }), "");
  const vars = analytics.goatcounterVars({
    name: "scroll",
    props: { depth: 25, path: "/now/?utm_source=promo&utm_campaign=spring" }
  });
  assert.deepEqual(vars, { event: true, path: "scroll-25:/now/", title: "scroll-25:/now/" });
  assert.equal(vars.q, undefined);
  assert.equal(analytics.goatcounterVars({ name: "pageview", props: { path: "/now/" } }), null);
});

test("GoatCounter's count.js keeps the toggle and forwards the query string", () => {
  const count = fs.readFileSync(path.join(root, "assets/count.js"), "utf8");
  assert.match(count, /location\.hash === '#toggle-goatcounter'/);
  assert.match(count, /localStorage\.setItem\('skipgc', 't'\)/);
  assert.match(count, /localStorage\.getItem\('skipgc'\) === 't'/);
  assert.match(count, /q:\s*location\.search/);
  const own = fs.readFileSync(path.join(root, "assets/analytics.js"), "utf8");
  assert.doesNotMatch(own, /document\.cookie/);
  assert.doesNotMatch(own, /localStorage/);
  assert.doesNotMatch(own, /sessionStorage/);
  assert.doesNotMatch(own, /setItem\(/);

  const on = analytics.countSettings(goat, {}, here);
  assert.equal(on.endpoint, "https://ajferguson.goatcounter.com/count");
  assert.equal(on.path, undefined);
  assert.equal(on.no_onload, undefined);
  const missing = analytics.countSettings(goat, {}, { path: "/no/such", hostname: "aj-ferguson.com", missing: true });
  assert.equal(missing.path, "404:/no/such");
  assert.equal(missing.event, true);
  assert.equal(missing.title, "404:/no/such");
  assert.equal(analytics.countSettings(goat, {}, { path: "/admin/", hostname: "aj-ferguson.com" }).no_onload, true);
  assert.equal(analytics.countSettings(goat, {}, { path: "/", hostname: "localhost" }).no_onload, true);
});

test("campaign tags are recognized and are not written into the event path", () => {
  assert.deepEqual(
    analytics.campaignFromSearch("?utm_source=promo&utm_medium=bot&utm_campaign=spring&ref=face&utm_term=secret"),
    { utm_source: "promo", utm_medium: "bot", utm_campaign: "spring", ref: "face" }
  );
  assert.deepEqual(analytics.campaignFromSearch("?ref=../secret&utm_source=ok"), { utm_source: "ok" });
  assert.deepEqual(analytics.campaignFromSearch(""), {});
  assert.equal(analytics.eventPath("read", { path: "/now/" }), "read:/now/");
});

test("scroll and engaged milestones fire once", () => {
  assert.deepEqual(analytics.nextScroll(0, {}), []);
  assert.deepEqual(analytics.nextScroll(25, {}), [25]);
  assert.deepEqual(analytics.nextScroll(100, {}), [25, 50, 75, 100]);
  assert.deepEqual(analytics.nextScroll(100, { 25: true, 50: true, 75: true, 100: true }), []);
  assert.equal(analytics.scrollPercent(0, 800, 800), 100);
  assert.deepEqual(analytics.nextEngaged(29, {}), []);
  assert.deepEqual(analytics.nextEngaged(30, {}), [30]);
  assert.deepEqual(analytics.nextEngaged(120, { 30: true, 60: true }), [120]);
  assert.deepEqual(analytics.nextEngaged(300, {}), [30, 60, 120, 300]);
});

test("a same-origin referrer is a hop and any other referrer is an entry", () => {
  assert.equal(
    analytics.hopPath("https://aj-ferguson.com/now/", "https://aj-ferguson.com/now/house-rules/"),
    "hop:/now/>/now/house-rules/"
  );
  assert.equal(
    analytics.hopPath("https://aj-ferguson.com/now/?utm_source=promo", "https://aj-ferguson.com/"),
    "hop:/now/>/"
  );
  assert.equal(analytics.hopPath("", "https://aj-ferguson.com/now/"), "hop:(entry)>/now/");
  assert.equal(
    analytics.hopPath("https://news.ycombinator.com/item", "https://aj-ferguson.com/now/"),
    "hop:(entry)>/now/"
  );
  assert.equal(
    analytics.hopPath("http://aj-ferguson.com/now/", "https://aj-ferguson.com/"),
    "hop:(entry)>/"
  );
  const vars = analytics.goatcounterVars({
    name: "hop",
    props: {
      referrer: "https://aj-ferguson.com/now/",
      page: "https://aj-ferguson.com/now/2026/12/08/house-rules/"
    }
  });
  assert.deepEqual(vars, {
    event: true,
    path: "hop:/now/>/now/2026/12/08/house-rules/",
    title: "hop:/now/>/now/2026/12/08/house-rules/"
  });
  assert.equal(vars.q, undefined);
  assert.equal(analytics.countSettings(goat, { doNotTrack: "1" }, here).no_onload, true);
  assert.equal(analytics.countSettings(goat, { globalPrivacyControl: true }, here).endpoint, undefined);
  assert.equal(analytics.requestFor(umami, {
    name: "hop",
    props: { referrer: "", page: "https://aj-ferguson.com/now/" }
  }, { hostname: "aj-ferguson.com" }, { doNotTrack: "yes" }), null);
});

test("clicks become rss, outbound, or nav paths", () => {
  const page = "https://aj-ferguson.com/now/";
  assert.equal(analytics.eventPath("rss", analytics.classifyClick("https://aj-ferguson.com/feed.xml", page).props), "rss:/now/");
  assert.equal(analytics.classifyClick("/feed.xml", page).name, "rss");
  assert.equal(analytics.eventPath("outbound", analytics.classifyClick("https://www.linkedin.com/in/aj-ferguson/", page).props), "out:www.linkedin.com");
  assert.equal(
    analytics.eventPath("nav", analytics.classifyClick("https://aj-ferguson.com/now/2026/12/08/house-rules/", page).props),
    "nav:/now/2026/12/08/house-rules/"
  );
  assert.equal(analytics.classifyClick("https://aj-ferguson.com/now/#content", page), null);
  assert.equal(analytics.classifyClick("mailto:a@b.c", page), null);
  assert.equal(analytics.classifyClick("javascript:alert(1)", page), null);
});

test("Umami is a secondary payload and reuses the same path", () => {
  const req = analytics.requestFor(umami, { name: "scroll", props: { depth: 25, path: "/now/" } }, { hostname: "aj-ferguson.com" }, {});
  assert.equal(req.url, "https://api-gateway.umami.dev/api/send");
  assert.equal(req.credentials, "omit");
  const body = JSON.parse(req.body);
  assert.equal(body.payload.name, "scroll-25:/now/");
  assert.equal(body.payload.data.path, "scroll-25:/now/");
  assert.equal(body.payload.id, undefined);
  assert.equal(analytics.requestFor(umami, { name: "scroll", props: { depth: 25, path: "/now/" } }, { hostname: "aj-ferguson.com" }, { doNotTrack: "1" }), null);
  assert.equal(analytics.requestFor(goat, { name: "scroll", props: { depth: 25, path: "/now/" } }, here, {}), null);
});

test("the public policy allows GoatCounter and gc.zgo.at", () => {
  const csp = analytics.publicCsp;
  assert.match(csp, /script-src 'self' https:\/\/gc\.zgo\.at/);
  assert.match(csp, /img-src 'self' https:\/\/\*\.goatcounter\.com https:\/\/gc\.zgo\.at/);
  assert.match(csp, /connect-src 'self' https:\/\/\*\.goatcounter\.com https:\/\/gc\.zgo\.at/);
  assert.match(csp, /form-action 'none'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});
