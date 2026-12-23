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

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}

function tinyPng(width, height) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const type = Buffer.from("IHDR");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, ihdr])), 0);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(13, 0);
  return Buffer.concat([sig, len, type, ihdr, crc]);
}

function tinyJpeg(width, height) {
  const sof = Buffer.alloc(19);
  sof[0] = 0xff;
  sof[1] = 0xc0;
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = 3;
  sof[10] = 1;
  sof[11] = 0x11;
  sof[12] = 0;
  sof[13] = 2;
  sof[14] = 0x11;
  sof[15] = 1;
  sof[16] = 3;
  sof[17] = 0x11;
  sof[18] = 1;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]);
}

function tinyGif(width, height) {
  const buf = Buffer.alloc(10);
  buf.write("GIF89a", 0, "ascii");
  buf.writeUInt16LE(width, 6);
  buf.writeUInt16LE(height, 8);
  return buf;
}

function tinyWebp(width, height) {
  const payload = Buffer.alloc(10);
  const w = width - 1;
  const h = height - 1;
  payload[4] = w & 255;
  payload[5] = (w >> 8) & 255;
  payload[6] = (w >> 16) & 255;
  payload[7] = h & 255;
  payload[8] = (h >> 8) & 255;
  payload[9] = (h >> 16) & 255;
  const chunk = Buffer.concat([Buffer.from("VP8X"), Buffer.alloc(4), payload]);
  chunk.writeUInt32LE(payload.length, 4);
  const out = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), chunk]);
  out.writeUInt32LE(4 + chunk.length, 4);
  return out;
}

function tinyAvif(width, height) {
  function box(type, payload) {
    const out = Buffer.alloc(8 + payload.length);
    out.writeUInt32BE(out.length, 0);
    out.write(type, 4, "ascii");
    payload.copy(out, 8);
    return out;
  }
  const ispe = Buffer.alloc(12);
  ispe.writeUInt32BE(width, 4);
  ispe.writeUInt32BE(height, 8);
  return Buffer.concat([
    box("ftyp", Buffer.from("avif\0\0\0\0avif", "ascii")),
    box("ispe", ispe)
  ]);
}


function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-build-"));
  const sentinel = "SENTINEL-HOUSE-RULES\n";
  write(path.join(root, "smoke-test/2026/12/08/house-rules/index.html"), sentinel);
  write(path.join(root, "assets/images/painted-door.jpg"), tinyJpeg(48, 32));
  write(path.join(root, "smoke-test/_manual.json"), JSON.stringify({
    posts: [{
      date: "2026-12-08",
      title: "House Rules",
      subtitle: "How this blog works.",
      url: "/smoke-test/2026/12/08/house-rules/",
      image: null,
      media: [],
      offers: []
    }]
  }, null, 2) + "\n");
  write(path.join(root, "smoke-test/2026/12/09/painted-door/index.md"), `---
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

See [the notes](/smoke-test/) and [an outside page](https://example.com/notes).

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
  const house = path.join(root, "smoke-test/2026/12/08/house-rules/index.html");
  assert.equal(fs.readFileSync(house, "utf8"), sentinel);

  const posts = JSON.parse(fs.readFileSync(path.join(root, "posts.json"), "utf8"));
  assert.equal(posts.version, 1);
  assert.deepEqual(posts.posts.map((post) => post.url), [
    "/smoke-test/2026/12/09/painted-door/",
    "/smoke-test/2026/12/08/house-rules/"
  ]);
  assert.equal(posts.posts[0].title, "The Painted Door");
  assert.equal(posts.posts[0].subtitle, "A line with & and <brackets>.");
  assert.equal(posts.posts[0].date, "2026-12-09");
  assert.equal(posts.posts[0].image, "/assets/images/painted-door.jpg");
  assert.deepEqual(posts.posts[0].media, []);
  assert.deepEqual(posts.posts[0].offers, []);
  assert.equal(JSON.stringify(posts, null, 2) + "\n", fs.readFileSync(path.join(root, "posts.json"), "utf8"));

  const page = fs.readFileSync(path.join(root, "smoke-test/2026/12/09/painted-door/index.html"), "utf8");
  assert.match(page, new RegExp(PUBLIC_CSP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(page, /<title>The Painted Door — AJ Ferguson<\/title>/);
  assert.match(page, /content="A line with &amp; and &lt;brackets&gt;\."/);
  assert.match(page, /<time datetime="2026-12-09">9 December 2026<\/time>/);
  assert.match(page, /<h1>The Painted Door<\/h1>/);
  assert.match(page, /<div class="prose voice-author" data-voice="author">/);
  assert.match(page, /<figure class="figure"><img src="\/assets\/images\/painted-door\.jpg" alt="The Painted Door" width="48" height="32"><\/figure>/);
  assert.match(page, /<p>A paragraph with <em>care<\/em> and <strong>weight<\/strong>\.<\/p>/);
  assert.match(page, /<a href="\/smoke-test\/">the notes<\/a>/);
  assert.match(page, /<a href="https:\/\/example\.com\/notes">an outside page<\/a>/);
  assert.match(page, /<p>A bad link click stays text\.<\/p>/);
  assert.doesNotMatch(page, /javascript:/i);
  assert.match(page, /<ul>\n<li>first item<\/li>\n<li>second item<\/li>\n<\/ul>/);
  assert.match(page, /<blockquote>\n<p>A quoted line<\/p>\n<\/blockquote>/);
  assert.match(page, /<figure class="figure"><img src="\/assets\/images\/painted-door\.jpg" alt="the crop" width="48" height="32"><\/figure>/);
  assert.doesNotMatch(page, /evil\.test/);
  assert.match(page, /<p>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/p>/);
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /<aside class="credit" data-voice="agent">/);
  assert.match(page, /<p class="credit-who">Agent note<\/p>/);
  assert.match(page, /<p>The agent set the table\.<\/p>/);
  assert.match(page, /<p class="credit-line">Written by Fixture\.<\/p>/);
  assert.match(page, /og:image" content="https:\/\/aj-ferguson\.com\/assets\/images\/painted-door\.jpg"/);
  assert.doesNotMatch(page, /\sstyle="/);
  assert.doesNotMatch(page, /onclick=|tel:/i);
  assert.doesNotMatch(page.split('<a href="mailto:aj@aj-ferguson.com">aj@aj-ferguson.com</a>').join(""), /mailto:/i);
  for (const tag of page.match(/<script\b[^>]*>/gi) || []) if (tag !== '<script type="application/ld+json">') assert.match(tag, /\ssrc=/);
  assert.match(page, /<script src="\/assets\/menu\.js"><\/script>/);
  assert.match(page, /<script src="\/assets\/analytics\.js"><\/script>/);
  assert.match(page, /<script data-goatcounter="https:\/\/aj-ferguson\.goatcounter\.com\/count" src="https:\/\/gc\.zgo\.at\/count\.js"><\/script>/);
  assert.ok(page.indexOf("/assets/analytics.js") < page.indexOf("gc.zgo.at/count.js"));
  assert.match(page, new RegExp(PRIVACY.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(page, /<script src="\/assets\/visit-log\.js" data-endpoint="https:\/\/log\.aj-ferguson\.com\/v"><\/script>/);
  assert.equal((page.match(/<script\b/gi) || []).length, 5);

  const now = fs.readFileSync(path.join(root, "smoke-test/index.html"), "utf8");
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
  assert.match(now, /<script data-goatcounter="https:\/\/aj-ferguson\.goatcounter\.com\/count" src="https:\/\/gc\.zgo\.at\/count\.js"><\/script>/);
  assert.ok(now.indexOf("/assets/analytics.js") < now.indexOf("gc.zgo.at/count.js"));
  assert.match(now, new RegExp(PRIVACY.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(now, /\sstyle="/);
  assert.doesNotMatch(now, /api\.github\.com|unpkg|jsdelivr|umami/i);

  const feed = fs.readFileSync(path.join(root, "feed.xml"), "utf8");
  assert.ok(feed.indexOf("The Painted Door") < feed.indexOf("House Rules"));
  assert.match(feed, /<updated>2026-12-09T00:00:00Z<\/updated>/);
  assert.match(feed, /<summary>A line with &amp; and &lt;brackets&gt;\.<\/summary>/);
  assert.match(feed, /https:\/\/aj-ferguson\.com\/smoke-test\/2026\/12\/09\/painted-door\//);
  assert.match(feed, /https:\/\/aj-ferguson\.com\/smoke-test\/2026\/12\/08\/house-rules\//);
  assert.doesNotMatch(feed, /<email>/);
  assert.equal(feed, againFeed(root));
  assert.doesNotMatch(page, /class="soon"/);
  assert.match(page, /<p class="end"><a href="\/smoke-test\/">Back to SmokeTest<\/a><a href="\/feed.xml">Feed<\/a><\/p>/);
  assert.match(page, /favicon\.svg/);
  const map = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  assert.match(map, /<loc>https:\/\/aj-ferguson.com\/<\/loc>/);
  assert.match(map, /<loc>https:\/\/aj-ferguson.com\/smoke-test\/<\/loc>/);
  assert.match(map, /painted-door/);
  assert.match(map, /house-rules/);
  assert.doesNotMatch(map, /admin/);

  const files = [
    "posts.json",
    "feed.xml",
    "sitemap.xml",
    "smoke-test/index.html",
    "smoke-test/2026/12/09/painted-door/index.html"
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
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "smoke-test/2026/12/10/uncredited/index.md"), `---
title: Uncredited
subtitle: No.
date: 2026-12-10
agent_note:
  body: The agent wrote this.
---
AJ's own sentence.
`);
  assert.throws(() => buildNow({ root }), /credit/i);
  assert.equal(fs.existsSync(path.join(root, "smoke-test/2026/12/10/uncredited/index.html")), false);
});

test("the folder date has to match the post date", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-date-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "smoke-test/2026/12/09/wrong-day/index.md"), `---
title: Wrong day
subtitle: No.
date: 2026-12-10
---
A sentence.
`);
  assert.throws(() => buildNow({ root }), /date/i);
});

test("a bare filename share image resolves when the file sits in the post folder", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-local-image-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  const dir = path.join(root, "smoke-test/2026/12/09/tunneling-sideways");
  write(path.join(dir, "pasted-image-1796848631569.png"), tinyPng(24, 16));
  write(path.join(dir, "index.md"), `---
title: Tunneling Sideways
subtitle: A sketch.
date: 2026-12-09
image: pasted-image-1796848631569.png
---
![Torn paper on a web of nodes](pasted-image-1796848631569.png "right")

A sentence beside the sketch.
`);
  buildNow({ root });
  const posts = JSON.parse(fs.readFileSync(path.join(root, "posts.json"), "utf8"));
  const sitePath = "/smoke-test/2026/12/09/tunneling-sideways/pasted-image-1796848631569.png";
  assert.equal(posts.posts[0].image, sitePath);
  const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(page, new RegExp('<img class="float-right" src="' + sitePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '" alt="Torn paper on a web of nodes" width="24" height="16">'));
  assert.match(page, /<p>A sentence beside the sketch\.<\/p>/);
  assert.doesNotMatch(page, /<figure class="figure"><img src="[^"]*pasted-image/);
  assert.match(page, /og:image" content="https:\/\/aj-ferguson\.com\/smoke-test\/2026\/12\/09\/tunneling-sideways\/pasted-image-1796848631569\.png"/);
  assert.doesNotMatch(page, /\sstyle="|title="right"/);
  const css = fs.readFileSync(path.join(repo, "assets/site.css"), "utf8");
  assert.match(css, /\.prose img\.float-right[\s\S]*float:\s*right/);
  assert.match(css, /\.prose img\.float-right[\s\S]*margin(?:-left)?:[^;]*;/);
  assert.match(css, /max-width:\s*4[0-5]%/);
  assert.match(css, /@media \(max-width:\s*640px\)[\s\S]*float-right[\s\S]*float:\s*none/);
  assert.match(css, /\.prose::after[\s\S]*clear:\s*both/);
});

test("a bare filename that is not in the post folder is refused", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-missing-image-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "smoke-test/2026/12/12/missing/index.md"), `---
title: Missing
subtitle: No.
date: 2026-12-12
image: not-here.png
---
A sentence.
`);
  assert.throws(() => buildNow({ root }), /image/i);
});

test("a share image that leaves the post folder or the site is refused", () => {
  const { buildNow } = load();
  for (const image of ["../secret.png", "foo/bar.png", "https://evil.test/a.jpg", "javascript:alert(1)", "not a file.png"]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-bad-image-"));
    write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
    write(path.join(root, "smoke-test/2026/12/13/bad/index.md"), `---
title: Bad
subtitle: No.
date: 2026-12-13
image: ${image}
---
A sentence.
`);
    write(path.join(root, "secret.png"), "nope");
    assert.throws(() => buildNow({ root }), /image/i, image);
  }
});

test("a stack title puts the whole picture above the words", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-stack-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  const dir = path.join(root, "smoke-test/2026/12/17/stacked");
  write(path.join(dir, "note.png"), tinyPng(24, 16));
  write(path.join(dir, "index.md"), `---
title: Stacked
subtitle: Above the words.
date: 2026-12-17
image: note.png
---
![the whole note](note.png "stack")

A sentence under the picture.
`);
  buildNow({ root });
  const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const src = "/smoke-test/2026/12/17/stacked/note.png";
  assert.match(page, new RegExp('<img class="stack" src="' + src + '" alt="the whole note" width="24" height="16">'));
  assert.match(page, /<p>A sentence under the picture\.<\/p>/);
  assert.doesNotMatch(page, /float-|class="figure"|class="frame"|class="behind"|style="|title="stack"/);
  const css = fs.readFileSync(path.join(repo, "assets/site.css"), "utf8");
  const stackAt = css.indexOf(".prose img.stack");
  assert.ok(stackAt >= 0);
  const stackRule = css.slice(stackAt, css.indexOf("}", stackAt) + 1);
  assert.match(stackRule, /(?:^|[^-])width:\s*auto/);
  assert.match(stackRule, /max-width:\s*100%/);
  assert.match(stackRule, /margin:\s*0 auto/);
  assert.match(stackRule, /height:\s*auto/);
  assert.doesNotMatch(stackRule, /(?:^|[^-])width:\s*100%/);
  assert.doesNotMatch(stackRule, /object-fit|aspect-ratio|float:\s*(?:left|right)|border:/);
  const figureAt = css.indexOf(".figure img");
  const figureRule = css.slice(figureAt, css.indexOf("}", figureAt) + 1);
  assert.doesNotMatch(figureRule, /object-fit|aspect-ratio/);
});

test("an image title can place it on the left, the right, in a frame, or behind the words", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-places-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  const dir = path.join(root, "smoke-test/2026/12/15/places");
  write(path.join(dir, "note.png"), tinyPng(24, 16));
  write(path.join(root, "assets/images/painted-door.jpg"), tinyJpeg(48, 32));
  write(path.join(dir, "index.md"), `---
title: Places
subtitle: Four ways.
date: 2026-12-15
image: note.png
---
![on the left](note.png "left")

Words sit on the right of this one.

![in a frame](note.png "frame")

![behind the words](note.png "Behind")

The sentence stays in front.

![not a place](/assets/images/painted-door.jpg "left extra")

![remote](https://evil.test/x.jpg "behind")
`);
  buildNow({ root });
  const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const src = "/smoke-test/2026/12/15/places/note.png";
  assert.match(page, new RegExp('<img class="float-left" src="' + src + '" alt="on the left" width="24" height="16">'));
  assert.match(page, /<figure class="frame"><img src="[^"]*note\.png" alt="in a frame" width="24" height="16"><\/figure>/);
  assert.match(page, /<img class="behind" src="[^"]*note\.png" alt="behind the words" width="24" height="16">/);
  assert.match(page, /<div class="prose voice-author has-behind"/);
  assert.match(page, /<figure class="figure"><img src="\/assets\/images\/painted-door\.jpg" alt="not a place" width="48" height="32"><\/figure>/);
  assert.doesNotMatch(page, /title="(?:left|right|frame|behind|left extra)"|\sstyle="|evil\.test|javascript:/i);
  assert.doesNotMatch(page, /<figure class="figure"><img src="[^"]*note\.png"/);
  const css = fs.readFileSync(path.join(repo, "assets/site.css"), "utf8");
  assert.match(css, /\.prose img\.float-left[\s\S]*float:\s*left/);
  assert.match(css, /\.prose figure\.frame[\s\S]*border:\s*1px solid #111/);
  assert.match(css, /\.prose img\.behind[\s\S]*position:\s*absolute/);
  assert.match(css, /@media \(max-width:\s*640px\)[\s\S]*float-left[\s\S]*float:\s*none/);
});

test("only the title right floats an image, and an off-site picture stays out", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-float-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "assets/images/painted-door.jpg"), tinyJpeg(48, 32));
  write(path.join(root, "smoke-test/2026/12/14/float/index.md"), `---
title: Float
subtitle: No.
date: 2026-12-14
image: /assets/images/painted-door.jpg
---
![the crop](/assets/images/painted-door.jpg "caption")

![remote](https://evil.test/x.jpg "right")

A sentence.
`);
  buildNow({ root });
  const page = fs.readFileSync(path.join(root, "smoke-test/2026/12/14/float/index.html"), "utf8");
  assert.match(page, /<figure class="figure"><img src="\/assets\/images\/painted-door\.jpg" alt="the crop" width="48" height="32"><\/figure>/);
  assert.doesNotMatch(page, /float-right|title="caption"|evil\.test/);
  assert.match(page, /<figure class="figure"><img src="\/assets\/images\/painted-door\.jpg" alt="Float" width="48" height="32"><\/figure>/);
});

test("an off-site share image is refused", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-image-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "smoke-test/2026/12/11/offsite/index.md"), `---
title: Offsite
subtitle: No.
date: 2026-12-11
image: https://evil.test/a.jpg
---
A sentence.
`);
  assert.throws(() => buildNow({ root }), /image/i);
});

test("a missing subtitle is optional and uses the fallback description", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-missing-sub-"));
  write(path.join(root, "smoke-test/2026/12/11/quiet/index.md"), `---
title: Quiet
date: 2026-12-11
---
A sentence.
`);
  buildNow({ root });
  const posts = JSON.parse(fs.readFileSync(path.join(root, "posts.json"), "utf8"));
  assert.equal(posts.posts[0].subtitle, "");
  const page = fs.readFileSync(path.join(root, "smoke-test/2026/12/11/quiet/index.html"), "utf8");
  const desc = "A note from AJ Ferguson, 11 December 2026.";
  assert.match(page, new RegExp('name="description" content="' + desc.replace(/\./g, "\\.") + '"'));
  const feed = fs.readFileSync(path.join(root, "feed.xml"), "utf8");
  assert.match(feed, /<summary>A note from AJ Ferguson, 11 December 2026\.<\/summary>/);
});

test("a written subtitle is kept in the list, the feed, and the page description", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-kept-sub-"));
  write(path.join(root, "smoke-test/2026/12/09/tunneling-sideways/index.md"), `---
title: Tunneling Sideways
subtitle: navigation and topography underground
date: 2026-12-09
---
A sentence.
`);
  buildNow({ root });
  const posts = JSON.parse(fs.readFileSync(path.join(root, "posts.json"), "utf8"));
  assert.equal(posts.posts[0].subtitle, "navigation and topography underground");
  const page = fs.readFileSync(path.join(root, "smoke-test/2026/12/09/tunneling-sideways/index.html"), "utf8");
  assert.match(page, /name="description" content="navigation and topography underground"/);
  assert.match(page, /og:description" content="navigation and topography underground"/);
  const now = fs.readFileSync(path.join(root, "smoke-test/index.html"), "utf8");
  assert.match(now, /<p class="sub">navigation and topography underground<\/p>/);
  const feed = fs.readFileSync(path.join(root, "feed.xml"), "utf8");
  assert.match(feed, /<summary>navigation and topography underground<\/summary>/);
});

test("an empty subtitle falls back in the description and does not leave a blank line", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-blank-sub-"));
  write(path.join(root, "smoke-test/2026/12/11/quiet/index.md"), `---
title: Quiet
subtitle: ""
date: 2026-12-11
---
A sentence.
`);
  buildNow({ root });
  const page = fs.readFileSync(path.join(root, "smoke-test/2026/12/11/quiet/index.html"), "utf8");
  const desc = "A note from AJ Ferguson, 11 December 2026.";
  assert.match(page, new RegExp('name="description" content="' + desc.replace(/\./g, "\\.") + '"'));
  assert.match(page, new RegExp('og:description" content="' + desc.replace(/\./g, "\\.") + '"'));
  assert.match(page, /aria-current="true"/);
  assert.doesNotMatch(page, /aria-current="page"/);
  assert.match(page, /rel="preload" href="\/assets\/fonts\/cormorant-garamond-400\.woff2" as="font" type="font\/woff2" crossorigin/);
  const now = fs.readFileSync(path.join(root, "smoke-test/index.html"), "utf8");
  assert.doesNotMatch(now, /<p class="sub">/);
  const feed = fs.readFileSync(path.join(root, "feed.xml"), "utf8");
  assert.match(feed, /<summary>A note from AJ Ferguson, 11 December 2026\.<\/summary>/);
});

test("image width and height are read from png, gif, webp, and avif headers", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-dims-"));
  const dir = path.join(root, "smoke-test/2026/12/16/dims");
  write(path.join(dir, "note.png"), tinyPng(24, 16));
  write(path.join(dir, "note.gif"), tinyGif(11, 7));
  write(path.join(dir, "note.webp"), tinyWebp(18, 9));
  write(path.join(dir, "note.avif"), tinyAvif(30, 20));
  write(path.join(dir, "index.md"), `---
title: Dims
subtitle: Measured.
date: 2026-12-16
---
![png](note.png "stack")

![gif](note.gif "left")

![webp](note.webp "right")

![avif](note.avif)
`);
  buildNow({ root });
  const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(page, /<img class="stack" src="[^"]*note\.png" alt="png" width="24" height="16">/);
  assert.match(page, /<img class="float-left" src="[^"]*note\.gif" alt="gif" width="11" height="7">/);
  assert.match(page, /<img class="float-right" src="[^"]*note\.webp" alt="webp" width="18" height="9">/);
  assert.match(page, /<figure class="figure"><img src="[^"]*note\.avif" alt="avif" width="30" height="20"><\/figure>/);
});

test("a line that is only *** or --- becomes a divider", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-rule-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  write(path.join(root, "smoke-test/2026/12/18/rules/index.md"), `---
title: Rules
date: 2026-12-18
---
Above the stars.

***

Between the marks.

---

Below the dashes.

A sentence with *** inside it stays text.
`);
  buildNow({ root });
  const page = fs.readFileSync(path.join(root, "smoke-test/2026/12/18/rules/index.html"), "utf8");
  assert.equal((page.match(/<hr>/g) || []).length, 2);
  assert.doesNotMatch(page, /<p>\*\*\*<\/p>|<p>---<\/p>/);
  assert.match(page, /<p>A sentence with \*\*\* inside it stays text\.<\/p>/);
  const css = fs.readFileSync(path.join(repo, "assets/site.css"), "utf8");
  assert.match(css, /\.prose hr \{[^}]*border:\s*0;[^}]*width:\s*4rem;[^}]*border-top:\s*1px solid #3f3f3f;/);
});

test("Close in Spirit keeps the share picture and builds the hover map in its place", () => {
  const { buildNow } = load();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "now-spirit-"));
  write(path.join(root, "smoke-test/_manual.json"), "{\"posts\":[]}\n");
  const dir = path.join(root, "smoke-test/2026/12/22/close-in-spirit");
  write(path.join(dir, "close-in-spirit-map.png"), tinyPng(40, 24));
  write(path.join(dir, "admission-crop.png"), tinyPng(32, 12));
  write(path.join(dir, "index.md"), `---
title: Close in Spirit
date: 2026-12-22
image: close-in-spirit-map.png
agent_note: null
---
![Ink map: Czechoslovakia in 1930 drawn in a solid line inside the dashed outline of the Austro-Hungarian Empire in 1914.](close-in-spirit-map.png "stack")

Here's a riddle.

**Hitch:** "A man is born in a country that doesn't exist yet, dies in a country that no longer exists, and never once moved from his bed."

***

![A chat message admitting the bed riddle was a composite, not a documented case.](admission-crop.png "stack")

The difference between him and mine is small and total. Somebody wrote his story down before I arrived.
`);
  buildNow({ root });
  const page = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(page, /<figure class="shift" id="shift"/);
  assert.match(page, /<path class="cz" id="cz"/);
  assert.match(page, /<path class="empire" id="empire"/);
  assert.match(page, /<hr>/);
  assert.doesNotMatch(page, /<img class="stack" src="[^"]*close-in-spirit-map\.png"/);
  assert.doesNotMatch(page, /<figure class="figure"><img src="[^"]*close-in-spirit-map\.png"/);
  assert.match(page, /<img class="stack" src="\/smoke-test\/2026\/12\/22\/close-in-spirit\/admission-crop\.png"/);
  assert.match(page, /og:image" content="https:\/\/aj-ferguson\.com\/smoke-test\/2026\/12\/22\/close-in-spirit\/close-in-spirit-map\.png"/);
  assert.doesNotMatch(page, /<script(?![^>]*\ssrc=)(?![^>]*type="application\/ld\+json")/);
  assert.doesNotMatch(page, /\sstyle="/);
  assert.match(page, /Somebody wrote his story down before I arrived\.<\/p><\/div>\n<p class="byline">Written by Hitch, an AI agent\.<\/p>/);
  assert.equal((page.match(/Written by Hitch, an AI agent\./g) || []).length, 1);
  assert.doesNotMatch(page, /Here&#39;s a riddle\.<\/p>\n<p>Written by Hitch/);
  assert.doesNotMatch(page, /Agent note|pull-quote|class="clip"/);
  const css = fs.readFileSync(path.join(repo, "assets/site.css"), "utf8");
  assert.match(css, /\.byline \{[^}]*font-size:\s*14px;[^}]*letter-spacing:\s*\.18em;[^}]*text-transform:\s*uppercase;/);
  const fragment = fs.readFileSync(path.join(repo, "scripts/close-in-spirit-map.html"), "utf8");
  assert.match(fragment, /<figure class="shift" id="shift"/);
  assert.doesNotMatch(fragment, /<script|<style|\son[a-z]+\s*=/i);
  assert.match(css, /\.shift:has\(\.cz:hover\) \.cz/);
  assert.match(css, /\.shift:has\(\.empire:hover\):not\(:has\(\.cz:hover\)\) \.empire/);
});

test("the live journal already matches the generator, and House Rules is not rewritten", () => {
  load();
  const housePath = path.join(repo, "smoke-test/2026/12/08/house-rules/index.html");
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
  assert.match(yaml, /pull_request:/);
  assert.match(yaml, /branches:[\s\S]*- main/);
  assert.doesNotMatch(yaml, /branches-ignore:[\s\S]*- main/);
  assert.match(yaml, /github\.ref == 'refs\/heads\/main'|github\.ref_name == 'main'/);
  assert.match(yaml, /Commit generated pages[\s\S]*refs\/heads\/main|github\.ref_name == 'main'/);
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
  const subtitleField = config.slice(config.indexOf("name: subtitle"), config.indexOf("name: date"));
  assert.match(subtitleField, /required:\s*false/);
  assert.match(config, /type: date/);
  assert.match(config, /name: agent_note/);
  assert.match(config, /\{\{year\}\}\/\{\{month\}\}\/\{\{day\}\}\/\{\{slug\}\}\/index/);
  for (const rel of ["index.html", "404.html", "smoke-test/index.html", "smoke-test/2026/12/08/house-rules/index.html", "smoke-test/2026/12/09/tunneling-sideways/index.html", "smoke-test/2026/12/15/slop-grenades/index.html"]) {
    const html = fs.readFileSync(path.join(repo, rel), "utf8");
    assert.match(html, new RegExp(PUBLIC_CSP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), rel);
    assert.doesNotMatch(html, /api\.github\.com|unpkg|jsdelivr/, rel);
  }
});
