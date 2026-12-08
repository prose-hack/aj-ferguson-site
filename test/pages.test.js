"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cal = require("../assets/calendar.js");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function contrastOnWhite(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return (1 + 0.05) / (L + 0.05);
}

test("posts.json is version 1 and contains only the draft post", () => {
  const feed = JSON.parse(read("posts.json"));
  const posts = cal.normalizePosts(feed);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Rules of the Game");
  assert.equal(posts[0].date, "2026-12-08");
  assert.equal(posts[0].url, "/now/2026/12/08/rules-of-the-game/");
  assert.equal(posts[0].image, null);
  assert.deepEqual(posts[0].media, []);
  assert.deepEqual(posts[0].offers, []);
  assert.doesNotMatch(read("posts.json"), /Sample:/);
});

test("the Now page lists the post and its December calendar without JavaScript", () => {
  const html = read("now/index.html");
  const mini = cal.renderMini(JSON.parse(read("posts.json")), 2026, 12);
  assert.ok(html.includes(mini));
  assert.match(html, /aria-label="Open December 2026 calendar"/);
  assert.match(html, />December 2026</);
  assert.doesNotMatch(html, />Open December 2026 calendar</);
  assert.doesNotMatch(html, /The body is AJ/);
  assert.match(html, /\[AJ's line, optional\]/);
  assert.match(html, /<dialog id="month"/);
  assert.match(html, /aria-label="December 8, 1 post"/);
  assert.doesNotMatch(html, /data-posts=/);
  assert.ok(html.indexOf("/now/2026/12/08/rules-of-the-game/") < html.lastIndexOf("/now/2026/12/08/rules-of-the-game/"));
  assert.match(html, /Draft placeholder\./);
  assert.doesNotMatch(html, /Sample:/);
});

test("samples stay out of the live journal, feed, and home page", () => {
  for (const file of ["posts.json", "feed.xml", "now/index.html", "index.html"]) {
    assert.doesNotMatch(read(file), /Sample:|samples\/posts\.json|\/samples\//, file);
  }
  const samples = cal.normalizePosts(JSON.parse(read("samples/posts.json")));
  assert.equal(samples.length, 3);
  const preview = read("samples/index.html");
  assert.ok(preview.includes(cal.renderMini(JSON.parse(read("samples/posts.json")), 2026, 11)));
  assert.match(preview, /noindex/);
  assert.match(preview, /data-posts="\/samples\/posts\.json"/);
  assert.match(read("samples/DELETE-THIS-FOLDER.txt"), /Delete this entire samples\/ folder/);
});

test("post 1 keeps AJ's placeholder outside the agent note, and the rules verbatim inside it", () => {
  const post = read("now/2026/12/08/rules-of-the-game/index.html");
  const aside = post.slice(post.indexOf("<aside"), post.indexOf("</aside>"));
  const rules = [
    "I write the posts. Every word of the body is mine.",
    "AI proofreads for grammar and spelling only. It doesn't rewrite my thinking or add ideas.",
    "Anything an agent wrote is credited to that agent, right where it appears.",
    "Posts are short, about 500 words at most, and often unfinished: a partial picture, a rough map of what I'm thinking through.",
    "Shipping something small beats polishing forever.",
    "Summarized by Face, my AI agent, from rules I dictated."
  ];
  for (const line of rules) {
    assert.ok(aside.includes(line), line);
    assert.equal(post.split(line).length - 1, 1, line);
  }
  assert.match(post, /<div class="prose voice-author">\s*<p>\[AJ's words go here\]<\/p>/);
  assert.doesNotMatch(aside, /\[AJ's words go here\]/);
  assert.match(aside, /data-voice="agent"/);
  assert.match(aside, /Agent note/);
  assert.doesNotMatch(aside, /credit-sign|>Face</);
  assert.match(aside, /class="credit-line">Summarized by Face/);
  assert.match(post, /Draft placeholder/);
  assert.match(post, /og:image" content="https:\/\/aj-ferguson.com\/assets\/og\/name-card\.png"/);
});

test("the feed carries the draft and not the samples", () => {
  const feed = read("feed.xml");
  assert.match(feed, /Rules of the Game/);
  assert.match(feed, /Draft placeholder\./);
  assert.match(feed, /https:\/\/aj-ferguson.com\/now\/2026\/12\/08\/rules-of-the-game\//);
  assert.doesNotMatch(feed, /Sample:/);
  assert.doesNotMatch(feed, /<email>/);
});

test("pages are static, locked down, and readable", () => {
  const pages = [
    "index.html",
    "now/index.html",
    "now/2026/12/08/rules-of-the-game/index.html",
    "samples/index.html"
  ];
  const css = read("assets/site.css");
  for (const hex of ["#111", "#111111", "#3f3f3f", "#4d4d4d"]) {
    if (hex === "#111111") continue;
    assert.ok(contrastOnWhite(hex.length === 4 ? "#" + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex) >= 4.5, hex);
  }
  assert.ok(contrastOnWhite("#3f3f3f") >= 4.5);
  assert.ok(contrastOnWhite("#4d4d4d") >= 4.5);
  assert.match(css, /\.prose, \.entry \.sub[\s\S]*font-weight: 400;/);
  assert.match(css, /font-size: 20px;/);
  assert.match(css, /max-width: 66ch;/);
  assert.match(css, /height: 100dvh;/);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /\.month \.cal td \{\s*height: 44px;/);
  assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic/);
  for (const file of pages) {
    const html = read(file);
    assert.match(html, /Content-Security-Policy/, file);
    assert.match(html, /form-action 'none'/, file);
    assert.match(html, /script-src 'self'/, file);
    assert.doesNotMatch(html, /onclick=|javascript:|mailto:|tel:/i, file);
    assert.doesNotMatch(html, /@[a-z0-9.-]+\.[a-z]{2,}/i, file);
    const scripts = html.match(/<script\b[^>]*>/gi) || [];
    assert.ok(scripts.length > 0, file);
    for (const tag of scripts) assert.match(tag, /\ssrc=/, tag);
    assert.doesNotMatch(html, /\sstyle="/, file);
  }
  assert.match(read("index.html"), /Knowledge, made ready for people and AI/);
  assert.equal(read("CNAME").trim(), "aj-ferguson.com");
});
