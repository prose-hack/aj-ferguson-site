"use strict";

// /library/: a living shelf of books AJ Ferguson has named (AJ go to publish, 2026-12-20).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const page = () => read("library/index.html");
const shelf = () => JSON.parse(read("library/_shelf.json"));

function attr(html, re) {
  const m = re.exec(html);
  return m ? m[1] : "";
}

test("the library page exists and uses the site's page shell", () => {
  const html = page();
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Library — AJ Ferguson<\/title>/);
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  assert.match(html, /<main id="content"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/aj-ferguson\.com\/library\/">/);
  assert.match(html, /<link rel="stylesheet" href="\/assets\/site\.css">/);
  assert.match(html, /Content-Security-Policy/);
});

test("library metadata is filled and the description is 120 to 160 characters", () => {
  const html = page();
  const desc = attr(html, /<meta name="description" content="([^"]*)">/);
  assert.ok(desc.length >= 120 && desc.length <= 160, "description length " + desc.length);
  for (const prop of ["og:title", "og:description", "og:type", "og:url", "og:image"]) {
    assert.ok(attr(html, new RegExp('<meta property="' + prop + '" content="([^"]+)">')), prop);
  }
  assert.match(html, /<meta name="twitter:card"/);
});

test("Certain Fragments by Tim Etchells is first on the shelf", () => {
  const books = shelf().books;
  assert.equal(books[0].title, "Certain Fragments");
  assert.equal(books[0].author, "Tim Etchells");
  const list = /<ol class="pubs shelf">([\s\S]*?)<\/ol>/.exec(page())[1];
  const items = list.match(/<li>[\s\S]*?<\/li>/g);
  assert.equal(items.length, books.length);
  assert.match(items[0], /Certain Fragments: Contemporary Performance and Forced Entertainment/);
  assert.match(items[0], /Tim Etchells/);
  books.forEach((b, i) => assert.ok(items[i].includes(b.title), b.title + " at position " + (i + 1)));
});

test("every shelf book carries an author and a year", () => {
  for (const b of shelf().books) {
    assert.ok(b.title && b.author && b.year, JSON.stringify(b));
  }
});

test("library JSON-LD is a CollectionPage with an ordered ItemList of Books", () => {
  const raw = attr(page(), /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const ld = JSON.parse(raw);
  assert.equal(ld["@type"], "CollectionPage");
  assert.equal(ld.mainEntity["@type"], "ItemList");
  const els = ld.mainEntity.itemListElement;
  assert.equal(els.length, shelf().books.length);
  els.forEach((e, i) => {
    assert.equal(e.position, i + 1);
    assert.equal(e.item["@type"], "Book");
  });
  assert.match(els[0].item.name, /^Certain Fragments/);
  assert.doesNotMatch(raw, /sameAs/);
});

test("library is linked from the footer, the site map, llms.txt, llms-full.txt, and the sitemap", () => {
  for (const f of ["index.html", "publications/index.html", "archive/index.html", "smoke-test/index.html", "library/index.html"]) {
    assert.match(read(f), /<p class="colo-links">[^]*href="\/library\/"[^]*<\/p>/, f);
  }
  assert.match(read("map/index.html"), /<a href="\/library\/">Library<\/a>/);
  assert.match(read("llms.txt"), /\(https:\/\/aj-ferguson\.com\/library\/\)/);
  assert.match(read("llms-full.txt"), /## Library[\s\S]*Certain Fragments/);
  assert.match(read("sitemap.xml"), /<loc>https:\/\/aj-ferguson\.com\/library\/<\/loc>/);
});

test("the library page keeps the site rules", () => {
  const files = ["library/index.html", "library/_shelf.json", "llms.txt", "sitemap.xml"].map(read).join("\n")
    + (/## Library[\s\S]*?(?=\n## |$)/.exec(read("llms-full.txt")) || [""])[0];
  for (const bad of [/linkedin/i, /sameAs/, /prose-hack/i, /blue cross/i, /bcbsnc/i, /badass/i, /ontology/i, /knowledge[- ]graph/i, /mailto:/i, /amazon\./i, /goodreads/i, /\(\d{3}\)\s*\d{3}-\d{4}/, /★|⭐/]) {
    assert.doesNotMatch(files, bad, String(bad));
  }
  assert.doesNotMatch(page(), /<form|comment/i);
});
