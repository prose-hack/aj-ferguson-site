"use strict";

// AJ 2026-12-20: publish the site address aj@aj-ferguson.com, and no other address.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const PUBLIC = "aj@aj-ferguson.com";
const FOOTER_LINK = '<a href="mailto:' + PUBLIC + '">' + PUBLIC + "</a>";

function siteFiles() {
  const skip = new Set([".git", ".github", "admin", "cms", "scripts", "test", "node_modules"]);
  const files = [];
  (function walk(dir, prefix) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".")) continue;
        if (!prefix && skip.has(entry.name)) continue;
        walk(path.join(dir, entry.name), prefix + entry.name + "/");
      } else if (/\.(html|xml|txt|md|json)$/.test(entry.name)) {
        files.push(prefix + entry.name);
      }
    }
  })(root, "");
  return files;
}

test("the home page footer links the public address", () => {
  assert.ok(read("index.html").includes(FOOTER_LINK));
});

test("every page with the footer links the public address", () => {
  const pages = siteFiles().filter((f) => f.endsWith(".html") && read(f).includes('class="colo-links"'));
  assert.ok(pages.length > 20, "found the footer pages");
  const missing = pages.filter((f) => !read(f).includes(FOOTER_LINK));
  assert.deepEqual(missing, []);
});

test("the home page Person data carries the public address", () => {
  const raw = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(read("index.html"))[1];
  const ld = JSON.parse(raw);
  const person = ld["@graph"].find((n) => n["@type"] === "Person");
  assert.equal(person.email, "mailto:" + PUBLIC);
});

test("llms.txt and llms-full.txt list the public address", () => {
  assert.match(read("llms.txt"), /## Contact\n\n- Email: aj@aj-ferguson\.com\n/);
  assert.match(read("llms-full.txt"), /## Contact\n\nEmail: aj@aj-ferguson\.com\n/);
});

test("no other email address appears anywhere on the public site", () => {
  const leaks = [];
  for (const f of siteFiles()) {
    const found = read(f).match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || [];
    for (const addr of found) if (addr.toLowerCase() !== PUBLIC) leaks.push(f + ": " + addr);
    if (/proton\.me|protonmail|gmail\.com|smoketest13|opayq|linkedin/i.test(read(f))) leaks.push(f + ": private or LinkedIn reference");
  }
  assert.deepEqual(leaks, []);
});
