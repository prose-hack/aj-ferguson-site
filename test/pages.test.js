"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cal = require("../assets/calendar.js");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function noteDescription(post) {
  const subtitle = typeof post.subtitle === "string" ? post.subtitle.trim() : "";
  if (subtitle) return subtitle;
  const parsed = cal.parseISODate(post.date);
  return "A note from AJ Ferguson, " + parsed.d + " " + MONTHS[parsed.m - 1] + " " + parsed.y + ".";
}

function contrastOnWhite(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return (1 + 0.05) / (L + 0.05);
}

test("posts.json is version 1 and contains House Rules", () => {
  const feed = JSON.parse(read("posts.json"));
  const posts = cal.normalizePosts(feed);
  const house = posts.find((post) => post.url === "/smoke-test/2026/12/08/house-rules/");
  assert.ok(house, "House Rules is present");
  assert.equal(house.title, "House Rules");
  assert.equal(house.subtitle, "How this blog works.");
  assert.equal(house.date, "2026-12-08");
  assert.equal(house.url, "/smoke-test/2026/12/08/house-rules/");
  assert.equal(house.image, null);
  assert.deepEqual(house.media, []);
  assert.deepEqual(house.offers, []);
  assert.ok(posts.length >= 1);
  assert.doesNotMatch(read("posts.json"), /Sample:/);
});

test("the SmokeTest page lists House Rules and the newest month without JavaScript", () => {
  const html = read("smoke-test/index.html");
  const feed = JSON.parse(read("posts.json"));
  const posts = cal.normalizePosts(feed);
  const newest = posts.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
  const parsed = cal.parseISODate(newest.date);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const label = months[parsed.m - 1] + " " + parsed.y;
  const mini = cal.renderMini(feed, parsed.y, parsed.m);
  assert.ok(html.includes(mini));
  assert.match(html, new RegExp('data-year="' + parsed.y + '" data-month="' + parsed.m + '"'));
  assert.match(html, new RegExp('aria-label="Open ' + label + ' calendar"'));
  assert.match(html, new RegExp(">" + label + "<"));
  if (parsed.y === 2026 && parsed.m === 12) {
    assert.match(html, /aria-label="December 8, 1 post"/);
  }
  assert.doesNotMatch(html, />Open December 2026 calendar</);
  assert.doesNotMatch(html, /The body is AJ/);
  assert.match(html, /\[AJ's line, optional\]/);
  assert.match(html, /<dialog id="month"/);
  assert.doesNotMatch(html, /data-posts=/);
  assert.ok(html.indexOf("/smoke-test/2026/12/08/house-rules/") < html.lastIndexOf("/smoke-test/2026/12/08/house-rules/"));
  assert.match(html, /How this blog works\./);
  assert.match(html, />House Rules</);
  assert.doesNotMatch(html, /Draft placeholder|\[AJ's words go here\]|Rules of the Game/);
  assert.doesNotMatch(html, /Sample:/);
});

test("samples are not in the repository or the live journal", () => {
  assert.equal(fs.existsSync(path.join(root, "samples")), false);
  for (const file of ["posts.json", "feed.xml", "smoke-test/index.html", "index.html", "assets/calendar.js"]) {
    assert.doesNotMatch(read(file), /Sample:|samples\/posts\.json|\/samples\//, file);
  }
});

test("House Rules is the credited note, with no draft placeholder", () => {
  const post = read("smoke-test/2026/12/08/house-rules/index.html");
  const aside = post.slice(post.indexOf("<aside"), post.indexOf("</aside>"));
  const rules = [
    "I write the posts. Every word of the body is mine.",
    "AI proofreads for grammar and spelling only. It doesn't rewrite my thinking or add ideas.",
    "Anything an agent wrote is credited to that agent, right where it appears.",
    "Posts are short, about 500 words at most, and often unfinished: a partial picture, a rough map of what I'm thinking through.",
    "Summarized by Face, my AI agent, from rules I dictated."
  ];
  for (const line of rules) {
    assert.ok(aside.includes(line), line);
    assert.equal(post.split(line).length - 1, 1, line);
  }
  assert.doesNotMatch(post, /\[AJ's words go here\]|Draft placeholder|Rules of the Game|voice-author/);
  assert.match(post, /<h1>House Rules<\/h1>/);
  assert.match(aside, /<p class="rules-title">House Rules<\/p>/);
  assert.match(aside, /data-voice="agent"/);
  assert.match(aside, /Agent note/);
  assert.doesNotMatch(aside, /credit-sign|>Face</);
  assert.match(aside, /class="credit-line">Summarized by Face/);
  assert.match(post, /content="How this blog works\."/);
  assert.match(post, /aria-current="true"/);
  assert.doesNotMatch(post, /aria-current="page"/);
  assert.match(post, /og:image" content="https:\/\/aj-ferguson.com\/assets\/og\/name-card\.png"/);
});

test("the feed carries House Rules and not the samples", () => {
  const feed = read("feed.xml");
  assert.match(feed, /House Rules/);
  assert.match(feed, /How this blog works\./);
  assert.match(feed, /https:\/\/aj-ferguson.com\/smoke-test\/2026\/12\/08\/house-rules\//);
  assert.doesNotMatch(feed, /Draft placeholder|Rules of the Game/);
  assert.doesNotMatch(feed, /Sample:/);
  assert.doesNotMatch(feed, /<email>/);
});

test("pages are static, locked down, and readable", () => {
  const pages = [
    "index.html",
    "404.html",
    "smoke-test/index.html",
    "smoke-test/2026/12/08/house-rules/index.html",
    "smoke-test/2026/12/09/tunneling-sideways/index.html",
    "smoke-test/2026/12/15/slop-grenades/index.html"
  ];
  const css = read("assets/site.css");
  for (const hex of ["#111", "#111111", "#3f3f3f", "#4d4d4d"]) {
    if (hex === "#111111") continue;
    assert.ok(contrastOnWhite(hex.length === 4 ? "#" + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex) >= 4.5, hex);
  }
  assert.ok(contrastOnWhite("#3f3f3f") >= 4.5);
  assert.ok(contrastOnWhite("#4d4d4d") >= 4.5);
  assert.match(css, /\.prose, \.entry \.sub[\s\S]*font-weight: 400;/);
  assert.match(css, /\.prose, \.entry \.sub[\s\S]*font-size: 22px;/);
  assert.match(css, /max-width: 66ch;/);
  assert.match(css, /body\.page main\.column \{\s*max-width: 66ch;/);
  assert.ok(contrastOnWhite("#5c5c5c") >= 4.5);
  assert.match(css, /\.tag \{[^}]*color: #5c5c5c;/);
  assert.match(css, /\.tag \{[^}]*font-size: clamp\(13px, 1\.2vw, 14px\);/);
  assert.match(css, /nav a:hover \{[^}]*text-decoration: underline;/);
  assert.doesNotMatch(css, /nav a:hover \{ color: #8a8a8a/);
  assert.match(css, /nav \{[^}]*visibility: hidden;/);
  assert.match(css, /font-style:\s*italic[\s\S]*cormorant-garamond-400-italic\.woff2/);
  assert.match(css, /body\.page \.post h1 \{\s*margin-bottom: 0\.65em;/);
  assert.match(css, /height: 100dvh;/);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /\.month \.cal td \{\s*height: 44px;/);
  assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic/);
  for (const file of pages) {
    const html = read(file);
    assert.match(html, /<nav id="site-nav" inert aria-hidden="true">/, file);
    assert.doesNotMatch(html, /class="soon"/, file);
    assert.match(html, /rel="icon" href="\/assets\/favicon\.svg"/, file);
    assert.match(html, /rel="apple-touch-icon" href="\/assets\/apple-touch-icon\.png"/, file);
    assert.match(html, /rel="preload" href="\/assets\/fonts\/cormorant-garamond-400\.woff2" as="font" type="font\/woff2" crossorigin/, file);
    assert.match(html, /Content-Security-Policy/, file);
    assert.match(html, /form-action 'none'/, file);
    assert.match(html, /script-src 'self'/, file);
    assert.doesNotMatch(html, /onclick=|javascript:|tel:/i, file);
    // AJ 2026-12-20: aj@aj-ferguson.com is the one public address; any other mailto or address is a leak.
    const withoutPublicEmail = html.split('<a href="mailto:aj@aj-ferguson.com">aj@aj-ferguson.com</a>').join("").split('"email":"mailto:aj@aj-ferguson.com"').join("");
    assert.doesNotMatch(withoutPublicEmail, /mailto:/i, file);
    assert.doesNotMatch(withoutPublicEmail, /@[a-z0-9.-]+\.[a-z]{2,}/i, file);
    const scripts = html.match(/<script\b[^>]*>/gi) || [];
    assert.ok(scripts.length > 0, file);
    for (const tag of scripts) if (tag !== '<script type="application/ld+json">') assert.match(tag, /\ssrc=/, tag);
    assert.doesNotMatch(html, /\sstyle="/, file);
    assert.match(html, /<script src="\/assets\/analytics\.js"><\/script>/, file);
    assert.match(html, /<script data-goatcounter="https:\/\/aj-ferguson\.goatcounter\.com\/count" src="https:\/\/gc\.zgo\.at\/count\.js"><\/script>/, file);
    assert.ok(html.indexOf("/assets/analytics.js") < html.indexOf("gc.zgo.at/count.js"), file);
    assert.match(html, /This site counts visits without cookies, ignores Do Not Track and Global Privacy Control, and stores one small flag in this browser when you opt out of counting\./, file);
    assert.doesNotMatch(html, /umami/i, file);
  }
  assert.match(read("404.html"), /class="page missing"/);
  assert.doesNotMatch(read("admin/index.html"), /analytics\.js|\/assets\/count\.js/);
  assert.match(read("index.html"), /Knowledge, made ready for people and AI/);
  assert.match(read("index.html"), /cormorant-garamond-300\.woff2/);
  assert.doesNotMatch(read("smoke-test/index.html"), /cormorant-garamond-300/);
  const sideways = read("smoke-test/2026/12/09/tunneling-sideways/index.html");
  const sidewaysPost = JSON.parse(read("posts.json")).posts.find((post) => post.url === "/smoke-test/2026/12/09/tunneling-sideways/");
  const sidewaysDesc = noteDescription(sidewaysPost);
  assert.match(sideways, new RegExp('name="description" content="' + escapeRegExp(sidewaysDesc) + '"'));
  assert.match(sideways, new RegExp('og:description" content="' + escapeRegExp(sidewaysDesc) + '"'));
  assert.match(sideways, /pasted-image-1796848631569\.webp" alt="[^"]*" width="329" height="286"/);
  assert.doesNotMatch(sideways, /pasted-image-1796848631569\.png/);
  assert.match(sideways, /<p class="end"><a href="\/smoke-test\/">Back to SmokeTest<\/a><a href="\/feed.xml">Feed<\/a><\/p>/);
  assert.match(read("smoke-test/2026/12/08/house-rules/index.html"), /Back to SmokeTest/);
  assert.match(read("404.html"), /name="robots" content="noindex"/);
  assert.match(read("404.html"), /<h1>That page isn't here\.<\/h1>/);
  assert.match(read("404.html"), /<a href="\/">Home<\/a><a href="\/smoke-test\/">SmokeTest<\/a>/);
  const map = read("sitemap.xml");
  assert.match(map, /<loc>https:\/\/aj-ferguson.com\/<\/loc>/);
  assert.match(map, /<loc>https:\/\/aj-ferguson.com\/smoke-test\/<\/loc>/);
  assert.match(map, /house-rules/);
  assert.match(map, /tunneling-sideways/);
  assert.doesNotMatch(map, /\/admin\//);
  const robots = read("robots.txt");
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Disallow: \/admin\//);
  assert.doesNotMatch(read("smoke-test/index.html"), /<p class="sub"><\/p>/);
  assert.match(read("feed.xml"), new RegExp("<summary>" + escapeRegExp(sidewaysDesc) + "</summary>"));
  assert.equal(read("CNAME").trim(), "aj-ferguson.com");
});

test("old /now/ URLs redirect cleanly to /smoke-test/ and stay noindex", () => {
  const redirects = [
    ["now/index.html", "/smoke-test/"],
    ["now/2026/12/08/house-rules/index.html", "/smoke-test/2026/12/08/house-rules/"],
    ["now/2026/12/09/tunneling-sideways/index.html", "/smoke-test/2026/12/09/tunneling-sideways/"],
    ["now/2026/12/15/slop-grenades/index.html", "/smoke-test/2026/12/15/slop-grenades/"]
  ];
  for (const [file, target] of redirects) {
    const html = read(file);
    assert.match(html, /<meta name="robots" content="noindex">/, file);
    assert.ok(html.includes('href="https://aj-ferguson.com' + target + '"'), file);
    assert.ok(html.includes('content="0; url=' + target + '"'), file);
  }
  const oldPaths = read("assets/old-paths.js");
  assert.match(oldPaths, /\/smoke-test\//);
});

// AJ 2026-12-20: aj-ferguson.com and LinkedIn stay separated, with no link in either direction.
test("no LinkedIn link on any site page, llms file, or the sitemap", () => {
  const skip = new Set([".git", ".github", "admin", "cms", "scripts", "test", "node_modules"]);
  const files = [];
  (function walk(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") && entry.isDirectory()) continue;
      if (entry.isDirectory()) {
        if (!prefix && skip.has(entry.name)) continue;
        walk(path.join(dir, entry.name), prefix + entry.name + "/");
      } else if (/\.(html|xml|txt|md|json|js)$/.test(entry.name)) {
        files.push(prefix + entry.name);
      }
    }
  })(root, "");
  for (const f of ["llms.txt", "llms-full.txt", "sitemap.xml"]) assert.ok(files.includes(f), f);
  assert.ok(files.filter((f) => f.endsWith(".html")).length > 20, "found the site pages");
  const hits = files.filter((f) => /linkedin\.com/i.test(read(f)));
  assert.deepEqual(hits, [], "linkedin.com found in: " + hits.join(", "));
});
