"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const cal = require("../assets/calendar.js");
const analytics = require("../assets/analytics.js");

const repo = path.join(__dirname, "..");
const script = path.join(repo, "scripts/build-now.js");
const PUBLIC_CSP = analytics.publicCsp;
const PRIVACY = "This site counts visits without cookies, ignores Do Not Track and Global Privacy Control, and stores one small flag in this browser when you opt out of counting.";

function load() {
  assert.equal(fs.existsSync(script), true, "scripts/build-now.js is missing");
  return require(script);
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-build-"));
  const sentinel = "SENTINEL-HOUSE-RULES\n";
  write(path.join(root, "now/2026/12/08/house-rules/index.html"), sentinel);
  write(path.join(root, "now/_manual.json"), JSON.stringify({
    posts: [{
      date: "2026-12-08",
      title: "House Rules",
      subtitle: "How this blog works.",
      url: "/now/2026/12/08/house-rules/",
      image: null,
      media: [],
      offers: []
    }]
  }, null, 2) + "\n");
  write(path.join(root, "now/2026/12/09/painted-door/index.md"), `---
title: "The Painted Door"
subtitle: "A line with & and <brackets>."
date: 2026-12-09
image: /assets/images/painted-door.jpg
agent_note:
  credit: "Written by Fixture."
  body: |
    The agent set the table.
---
A paragraph with *care* and **weight**.

See [the notes](/now/) and [an outside page](https://example.com/notes).

A bad link [click](javascript:alert(1)) stays text.

- first item
- second item

> A quoted line

![the crop](/assets/images/painted-door.jpg)

![remote](https://evil.test/x.jpg)

<script>alert(1)</script>
`);
  return { root, sentinel };
}

test("a two-post fixture builds the page, the indexes, and leaves the hand-written post alone", () => {
  const { buildNow } = load();
  const { root, sentinel } = fixture();
  const first = buildNow({ root });
  const again = buildNow({ root });
  const house = path.join(root, "now/2026/12/08/house-rules/index.html");
  assert.equal(fs.readFileSync(house, "utf8"), sentinel);

  const posts = JSON.parse(fs.readFileSync(path.join(root, "posts.json"), "utf8"));
  assert.equal(posts.version, 1);
  assert.deepEqual(posts.posts.map((post) => post.url), [
    "/now/2026/12/09/painted-door/",
    "/now/2026/12/08/house-rules/"
  ]);
  assert.equal(posts.posts[0].title, "The Painted Door");
  assert.equal(posts.posts[0].subtitle, "A line with & and <brackets>.");
  assert.equal(posts.posts[0].date, "2026-12-09");
  assert.equal(posts.posts[0].image, "/assets/images/painted-door.jpg");
  assert.deepEqual(posts.posts[0].media, []);
  assert.deepEqual(posts.posts[0].offers, []);
  assert.equal(JSON.stringify(posts, null, 2) + "\n", fs.readFileSync(path.join(root, "posts.json"), "utf8"));

  const page = fs.readFileSync(path.join(root, "now/2026/12/09/painted-door/index.html"), "utf8");
  assert.match(page, new RegExp(PUBLIC_CSP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(page, /<title>The Painted Door — AJ Ferguson<\/title>/);
  assert.match(page, /content="A line with &amp; and &lt;brackets&gt;\."/);
  assert.match(page, /<time datetime="2026-12-09">9 December 2026<\/time>/);
  assert.match(page, /<h1>The Painted Door<\/h1>/);
  assert.match(page, /<div class="prose voice-author" data-voice="author">/);
  assert.match(page, /<figure class="figure"><img src="\/assets\/images\/painted-door\.jpg" alt="The Painted Door"><\/figure>/);
  assert.match(page, /<p>A paragraph with <em>care<\/em> and <strong>weight<\/strong>\.<\/p>/);
  assert.match(page, /<a href="\/now\/">the notes<\/a>/);
  assert.match(page, /<a href="https:\/\/example\.com\/notes">an outside page<\/a>/);
  assert.match(page, /<p>A bad link click stays text\.<\/p>/);
  assert.doesNotMatch(page, /javascript:/i);
  assert.match(page, /<ul>\n<li>first item<\/li>\n<li>second item<\/li>\n<\/ul>/);
  assert.match(page, /<blockquote>\n<p>A quoted line<\/p>\n<\/blockquote>/);
  assert.match(page, /<figure class="figure"><img src="\/assets\/images\/painted-door\.jpg" alt="the crop"><\/figure>/);
  assert.doesNotMatch(page, /evil\.test/);
  assert.match(page, /<p>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/p>/);
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /<aside class="credit" data-voice="agent">/);
  assert.match(page, /<p class="credit-who">Agent note<\/p>/);
  assert.match(page, /<p>The agent set the table\.<\/p>/);
  assert.match(page, /<p class="credit-line">Written by Fixture\.<\/p>/);
  assert.match(page, /og:image" content="https:\/\/aj-ferguson\.com\/assets\/images\/painted-door\.jpg"/);
  assert.doesNotMatch(page, /\sstyle="/);
  assert.doesNotMatch(page, /onclick=|mailto:|tel:/i);
  for (const tag of page.match(/<script\b[^>]*>/gi) || []) assert.match(tag, /\ssrc=/);
  assert.match(page, /<script src="\/assets\/menu\.js"><\/script>/);
  assert.match(page, /<script src="\/assets\/analytics\.js"><\/script>/);
  assert.match(page, /<script src="\/assets\/count\.js"><\/script>/);
  assert.ok(page.indexOf("/assets/analytics.js") < page.indexOf("/assets/count.js"));
  assert.match(page, new RegExp(PRIVACY.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal((page.match(/<script\b/gi) || []).length, 3);

  const now = fs.readFileSync(path.join(root, "now/index.html"), "utf8");
  const mini = cal.renderMini(posts, 2026, 12);
  assert.ok(now.includes(mini));
  assert.match(now, /data-year="2026" data-month="12"/);
  assert.match(now, /aria-label="Open December 2026 calendar"/);
  assert.match(now, /id="day-2026-12-09"/);
  assert.match(now, /id="day-2026-12-08"/);
  assert.ok(now.indexOf("The Painted Door") < now.indexOf("House Rules"));
  assert.match(now, /A line with &amp; and &lt;brackets&gt;\./);
  assert.match(now, /How this blog works\./);
  assert.match(now, new RegExp(PUBLIC_CSP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(now, /<script src="\/assets\/analytics\.js"><\/script>/);
  assert.match(now, /<script src="\/assets\/count\.js"><\/script>/);
  assert.ok(now.indexOf("/assets/analytics.js") < now.indexOf("/assets/count.js"));
  assert.match(now, new RegExp(PRIVACY.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(now, /\sstyle="/);
  assert.doesNotMatch(now, /api\.github\.com|unpkg|jsdelivr|src="https:\/\/gc\.zgo\.at|umami/i);

  const feed = fs.readFileSync(path.join(root, "feed.xml"), "utf8");
  assert.ok(feed.indexOf("The Painted Door") < feed.indexOf("House Rules"));
  assert.match(feed, /<updated>2026-12-09T00:00:00Z<\/updated>/);
  assert.match(feed, /<summary>A line with &amp; and &lt;brackets&gt;\.<\/summary>/);
  assert.match(feed, /https:\/\/aj-ferguson\.com\/now\/2026\/12\/09\/painted-door\//);
  assert.match(feed, /https:\/\/aj-ferguson\.com\/now\/2026\/12\/08\/house-rules\//);
  assert.doesNotMatch(feed, /<email>/);
  assert.equal(feed, againFeed(root));

  const files = [
    "posts.json",
    "feed.xml",
    "now/index.html",
    "now/2026/12/09/painted-door/index.html"
  ];
  for (const rel of files) {
    assert.equal(
      fs.readFileSync(path.join(root, rel), "utf8"),
      fs.readFileSync(path.join(root, rel), "utf8")
    );
  }
  assert.deepEqual(first.written.slice().sort(), again.written.slice().sort());
  const before = files.map((rel) => fs.readFileSync(path.join(root, rel), "utf8"));
  buildNow({ root });
  files.forEach((rel, i) => {
    assert.equal(fs.readFileSync(path.join(root, rel), "utf8"), before[i], rel);
  });

  fs.writeFileSync(path.join(root, "posts.json"), "{}\n");
  assert.throws(() => buildNow({ root, check: true }), /posts\.json/);
  assert.equal(fs.readFileSync(path.join(root, "posts.json"), "utf8"), "{}\n");
  buildNow({ root, check: false });
  assert.doesNotThrow(() => buildNow({ root, check: true }));
});

function againFeed(root) {
  return fs.readFileSync(path.join(root, "feed.xml"), "utf8");
}

test("an agent note with no credit line is refused", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-credit-"));
  write(path.join(root, "now/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "now/2026/12/10/uncredited/index.md"), `---
title: Uncredited
subtitle: No.
date: 2026-12-10
agent_note:
  body: The agent wrote this.
---
AJ's own sentence.
`);
  assert.throws(() => buildNow({ root }), /credit/i);
  assert.equal(fs.existsSync(path.join(root, "now/2026/12/10/uncredited/index.html")), false);
});

test("the folder date has to match the post date", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-date-"));
  write(path.join(root, "now/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "now/2026/12/09/wrong-day/index.md"), `---
title: Wrong day
subtitle: No.
date: 2026-12-10
---
A sentence.
`);
  assert.throws(() => buildNow({ root }), /date/i);
});

test("an off-site share image is refused", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-image-"));
  write(path.join(root, "now/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "now/2026/12/11/offsite/index.md"), `---
title: Offsite
subtitle: No.
date: 2026-12-11
image: https://evil.test/a.jpg
---
A sentence.
`);
  assert.throws(() => buildNow({ root }), /image/i);
});

test("the live journal already matches the generator, and House Rules is not rewritten", () => {
  load();
  const housePath = path.join(repo, "now/2026/12/08/house-rules/index.html");
  const before = fs.readFileSync(housePath);
  const run = spawnSync(process.execPath, [script, "--check"], { cwd: repo, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.deepEqual(fs.readFileSync(housePath), before);
});

test("the workflow builds on the pull request and does not commit its own commit twice", () => {
  const yaml = fs.readFileSync(path.join(repo, ".github/workflows/check.yml"), "utf8");
  assert.match(yaml, /contents:\s*write/);
  assert.match(yaml, /node scripts\/build-now\.js/);
  assert.match(yaml, /node scripts\/build-now\.js --check|build-now\.js --check/);
  assert.match(yaml, /node --test/);
  assert.match(yaml, /github-actions\[bot\]/);
  assert.match(yaml, /branches-ignore:[\s\S]*- main/);
});

test("the admin page is self-hosted and the public pages keep the strict policy", () => {
  const admin = fs.readFileSync(path.join(repo, "admin/index.html"), "utf8");
  const config = fs.readFileSync(path.join(repo, "admin/config.yml"), "utf8");
  assert.match(admin, /src="\/admin\/cms\/sveltia-cms\.js"/);
  assert.match(admin, /type="module"/);
  assert.doesNotMatch(admin, /unpkg|jsdelivr|googleapis|googletagmanager|cloudflare/i);
  assert.match(admin, /https:\/\/api\.github\.com/);
  assert.match(admin, /unsafe-inline/);
  assert.match(admin, /frame-src blob:/);
  assert.match(admin, /form-action 'none'|form-action 'self'/);
  assert.equal(fs.existsSync(path.join(repo, "admin/cms/sveltia-cms.js")), true);
  assert.doesNotMatch(admin, /analytics\.js|\/assets\/count\.js|counts visits without cookies/);
  assert.doesNotMatch(config, /ghp_|github_pat_|token:/i);
  assert.match(config, /repo: prose-hack\/aj-ferguson-site/);
  assert.match(config, /editorial_workflow/);
  assert.match(config, /auth_methods: \[token\]/);
  assert.match(config, /type: date/);
  assert.match(config, /name: agent_note/);
  assert.match(config, /\{\{year\}\}\/\{\{month\}\}\/\{\{day\}\}\/\{\{slug\}\}\/index/);
  for (const rel of ["index.html", "404.html", "now/index.html", "now/2026/12/08/house-rules/index.html"]) {
    const html = fs.readFileSync(path.join(repo, rel), "utf8");
    assert.match(html, new RegExp(PUBLIC_CSP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), rel);
    assert.doesNotMatch(html, /api\.github\.com|unpkg|jsdelivr/, rel);
  }
});
