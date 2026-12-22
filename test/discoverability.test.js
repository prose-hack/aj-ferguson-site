"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const SITE = "https://aj-ferguson.com";

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

test("llms-full.txt has no root-relative links, and its site links point at real files", () => {
  const full = read("llms-full.txt");
  assert.doesNotMatch(full, /\]\(\s*\/(?!\/)/, "Markdown link or image target starting with /");
  assert.doesNotMatch(full, /\b(href|src)=["']\/(?!\/)/i, "href or src starting with /");
  assert.doesNotMatch(full, /^\s{0,3}\[[^\]]+\]:\s*\/(?!\/)/m, "reference link starting with /");
  const targets = [...full.matchAll(/\]\((https:\/\/aj-ferguson\.com\/[^)\s]*)\)/g)].map((m) => m[1]);
  assert.ok(targets.length >= 6, "the rewritten links are present");
  for (const t of targets) {
    const rel = decodeURIComponent(new URL(t).pathname).replace(/^\//, "");
    const file = rel === "" || rel.endsWith("/") ? rel + "index.html" : rel;
    assert.ok(fs.existsSync(path.join(root, file)), t);
  }
});

test("library archive links in llms-full.txt keep the year off the URL", () => {
  const full = read("llms-full.txt");
  assert.match(full, /\[Figuring Out What’s in My Library and Why\]\(https:\/\/aj-ferguson\.com\/2009\/07\/figuring-out-whats-in-my-library-and-why\/\) 2009/);
  assert.match(full, /\[Books worth Looking Into\]\(https:\/\/aj-ferguson\.com\/2015\/03\/books-worth-looking-into\/\) 2015/);
  assert.doesNotMatch(full, /why\/\)2009/);
  assert.doesNotMatch(full, /into\/\)2015/);
});

test("/archive/, /map/, and /smoke-test/ carry CollectionPage JSON-LD with no leaks", () => {
  const names = {
    "archive/index.html": "Archive",
    "map/index.html": "Site map",
    "smoke-test/index.html": "SmokeTest"
  };
  for (const [file, name] of Object.entries(names)) {
    const html = read(file);
    const blocks = jsonLdBlocks(html);
    assert.equal(blocks.length, 1, file);
    const ld = blocks[0];
    assert.equal(ld["@context"], "https://schema.org", file);
    assert.equal(ld["@type"], "CollectionPage", file);
    assert.equal(ld.name, name, file);
    assert.equal(ld.url, SITE + "/" + file.replace(/index\.html$/, ""), file);
    assert.ok(ld.description && ld.description.length > 0, file);
    assert.equal(ld.isPartOf["@id"], SITE + "/#website", file);
    assert.equal(ld.author.name, "AJ Ferguson", file);
    assert.equal(ld.author["@id"], SITE + "/#person", file);
    const raw = JSON.stringify(ld);
    assert.doesNotMatch(raw, /prose-hack/i, file);
    assert.doesNotMatch(raw, /linkedin\.com/i, file);
    assert.doesNotMatch(raw, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|"postalCode"|"streetAddress"|"telephone"|"email"|"birthDate"/, "no email, phone, or postal code: " + file);
    for (const tag of html.match(/<script\b[^>]*>/gi) || []) if (tag !== '<script type="application/ld+json">') assert.match(tag, /\ssrc=/, tag);
  }
});

test("SmokeTest notes belong to the SmokeTest collection in JSON-LD", () => {
  const posts = JSON.parse(read("posts.json")).posts;
  for (const post of posts) {
    const file = post.url.replace(/^\//, "") + "index.html";
    const ld = jsonLdBlocks(read(file))[0];
    assert.equal(ld["@type"], "BlogPosting", file);
    assert.equal(ld.isPartOf["@type"], "CollectionPage", file);
    assert.equal(ld.isPartOf.name, "SmokeTest", file);
    assert.equal(ld.isPartOf.url, SITE + "/smoke-test/", file);
  }
});

test("every SmokeTest note keeps a noindex /now/ redirect", () => {
  const posts = JSON.parse(read("posts.json")).posts;
  const listing = read("now/index.html");
  assert.match(listing, /<meta name="robots" content="noindex">/);
  assert.match(listing, /href="https:\/\/aj-ferguson\.com\/smoke-test\/"/);
  for (const post of posts) {
    const file = "now/" + post.url.replace(/^\/smoke-test\//, "") + "index.html";
    const html = read(file);
    assert.match(html, /<meta name="robots" content="noindex">/, file);
    assert.ok(html.includes('href="https://aj-ferguson.com' + post.url + '"'), file);
    assert.ok(html.includes('content="0; url=' + post.url + '"'), file);
  }
});

test("no public page, llms file, or sitemap names the anonymous GitHub account", () => {
  const files = ["llms.txt", "llms-full.txt", "sitemap.xml", "robots.txt", "feed.xml"];
  const walk = (dir, prefix) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".") || (!prefix && ["admin", "cms", "scripts", "test", "node_modules"].includes(e.name))) continue;
      if (e.isDirectory()) walk(path.join(dir, e.name), prefix + e.name + "/");
      else if (e.name.endsWith(".html")) files.push(prefix + e.name);
    }
  };
  walk(root, "");
  for (const f of files) assert.doesNotMatch(read(f), /prose-hack/i, f);
});
