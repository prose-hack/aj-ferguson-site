"use strict";

/*
 * Discoverability metadata, added to every public page after the other builds.
 *
 * Adds, inside one marked block in <head> (rewritten on every build, so new pages get it too):
 *   - <link rel="canonical"> where the page has none
 *   - the Atom feed link where the page has none
 *   - <link rel="describedby" href="/llms.txt">
 *   - <link rel="alternate" type="text/markdown"> where the page has a Markdown source beside it
 *   - og:site_name and og:locale
 *   - Twitter/X card tags, copied from the page's own Open Graph tags
 *   - JSON-LD: WebSite + Person on the home page, BlogPosting on posts, CollectionPage on /publications/,
 *     /library/, /smoke-test/, /archive/, and /map/
 *   - rel="me" links to AJ's own profiles, on the home page
 * In <body> it adds IndieWeb microformats classes only (h-card on the home page, h-entry on posts).
 * Nothing visible changes.
 *
 * It also writes llms-full.txt: the text of every published page, in Markdown, for agents.
 * Never add an address, phone, email, birth date, or postal code here.
 * Node's own libraries only.
 */

const fs = require("node:fs");
const path = require("node:path");

const SITE = "https://aj-ferguson.com";
const PERSON_ID = SITE + "/#person";
const PROFILES = ["https://x.com/AJ_Ferguson"];
const SKIP_DIRS = new Set([".git", ".github", "admin", "cms", "assets", "scripts", "test", "node_modules"]);
const LIST_PAGES = new Set(["smoke-test/index.html", "archive/index.html", "map/index.html", "publications/index.html"]);
const SECTIONS = { "/smoke-test/": "SmokeTest", "/archive/": "Archive", "/map/": "Site map" };
const BEGIN = "<!-- meta:begin (scripts/build-meta.js) -->";
const END = "<!-- meta:end -->";

function escapeHtml(v) {
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function decodeEntities(v) {
  return String(v)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function reEscape(s) {
  return s.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
}

function walkHtml(dir, prefix, found) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!prefix && SKIP_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith(".")) continue;
      walkHtml(path.join(dir, entry.name), prefix + entry.name + "/", found);
    } else if (entry.isFile() && entry.name === "index.html") {
      found.push(prefix + entry.name);
    }
  }
}

function urlForFile(rel) {
  return "/" + rel.replace(/index\.html$/, "");
}

function metaContent(head, attr, name) {
  const re = new RegExp('<meta\\s+' + attr + '="' + reEscape(name) + '"\\s+content="([^"]*)"', "i");
  const m = re.exec(head);
  return m ? m[1] : "";
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

function addClass(tag, cls) {
  const m = /^<([a-z0-9]+)([^>]*?)class="([^"]*)"([^>]*)>$/i.exec(tag);
  if (!m) return tag.replace(/^<([a-z0-9]+)/i, "<$1 class=\"" + cls + "\"");
  const list = m[3].split(/\s+/).filter(Boolean);
  if (!list.includes(cls)) list.push(cls);
  return "<" + m[1] + m[2] + 'class="' + list.join(" ") + '"' + m[4] + ">";
}

function jsonLd(obj) {
  return '<script type="application/ld+json">' + JSON.stringify(obj).replace(/</g, "\\u003c") + "<\/script>\n";
}

function personRef() {
  return { "@type": "Person", "@id": PERSON_ID, name: "AJ Ferguson", url: SITE + "/" };
}

function markdownSource(root, rel) {
  const md = rel.replace(/index\.html$/, "index.md");
  return fs.existsSync(path.join(root, md)) ? "/" + md : "";
}

// Undo what applyMeta adds, so the earlier builds can compare their own output with the file on disk.
function stripMeta(html) {
  if (typeof html !== "string") return html;
  return html.replace(new RegExp("\\n?" + reEscape(BEGIN) + "[\\s\\S]*?" + reEscape(END) + "\\n"), "\n");
}

function applyMeta(html, rel, root, pubs) {
  if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)) return html;
  const url = urlForFile(rel);
  if (html.indexOf("</head>") === -1) return html;

  // Remove the block from the last build.
  let out = html.replace(new RegExp("\\n?" + reEscape(BEGIN) + "[\\s\\S]*?" + reEscape(END) + "\\n"), "\n");
  const head = out.slice(0, out.indexOf("</head>"));

  const isHome = url === "/";
  const isPost = /<main[^>]*class="[^"]*\bpost\b/.test(out);
  const isPubs = url === "/publications/";
  const isLibrary = url === "/library/";
  const ogTitle = metaContent(head, "property", "og:title");
  const ogDesc = metaContent(head, "property", "og:description");
  const ogImage = metaContent(head, "property", "og:image");
  const ogAlt = metaContent(head, "property", "og:image:alt");
  const titleTag = (/<title>([\s\S]*?)<\/title>/.exec(head) || [])[1] || "";
  const pageTitle = decodeEntities(titleTag).replace(/ — AJ Ferguson$/, "");

  let block = BEGIN + "\n";
  if (!/rel="canonical"/.test(head)) block += '<link rel="canonical" href="' + SITE + url + '">\n';
  if (!/rel="alternate" type="application\/atom\+xml"/.test(head)) {
    block += '<link rel="alternate" type="application/atom+xml" title="AJ Ferguson — SmokeTest" href="/feed.xml">\n';
  }
  block += '<link rel="describedby" href="/llms.txt">\n';
  const md = markdownSource(root, rel);
  if (md) block += '<link rel="alternate" type="text/markdown" href="' + md + '">\n';
  if (isHome) for (const p of PROFILES) block += '<link rel="me" href="' + p + '">\n';
  if (!/property="og:site_name"/.test(head)) block += '<meta property="og:site_name" content="AJ Ferguson">\n';
  if (!/property="og:locale"/.test(head)) block += '<meta property="og:locale" content="en_US">\n';
  block += '<meta name="twitter:card" content="summary_large_image">\n';
  if (ogTitle) block += '<meta name="twitter:title" content="' + ogTitle + '">\n';
  if (ogDesc) block += '<meta name="twitter:description" content="' + ogDesc + '">\n';
  if (ogImage) block += '<meta name="twitter:image" content="' + ogImage + '">\n';
  if (ogAlt) block += '<meta name="twitter:image:alt" content="' + ogAlt + '">\n';

  if (isHome) {
    block += jsonLd({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite", "@id": SITE + "/#website", url: SITE + "/", name: "AJ Ferguson",
          description: decodeEntities(metaContent(head, "name", "description")), inLanguage: "en",
          publisher: { "@id": PERSON_ID }
        },
        {
          "@type": "Person", "@id": PERSON_ID, name: "AJ Ferguson", url: SITE + "/",
          description: "Knowledge, made ready for people and AI.",
          email: "mailto:aj@aj-ferguson.com",
          sameAs: PROFILES
        }
      ]
    });
  } else if (isPost) {
    const date = (/<time[^>]* datetime="(\d{4}-\d{2}-\d{2})/.exec(out) || [])[1] || "";
    const post = {
      "@context": "https://schema.org", "@type": "BlogPosting",
      headline: pageTitle, url: SITE + url, mainEntityOfPage: SITE + url,
      author: personRef(), inLanguage: "en"
    };
    if (ogDesc) post.description = decodeEntities(ogDesc);
    if (date) post.datePublished = date;
    if (ogImage) post.image = ogImage;
    if (/<main[^>]*class="[^"]*\barchived\b/.test(out)) post.isPartOf = { "@type": "CollectionPage", name: "Archive", url: SITE + "/archive/" };
    else if (/^\/smoke-test\/\d{4}\//.test(url)) post.isPartOf = { "@type": "CollectionPage", name: "SmokeTest", url: SITE + "/smoke-test/" };
    block += jsonLd(post);
  } else if (SECTIONS[url]) {
    block += jsonLd({
      "@context": "https://schema.org", "@type": "CollectionPage", name: SECTIONS[url],
      url: SITE + url, description: decodeEntities(metaContent(head, "name", "description")),
      isPartOf: { "@type": "WebSite", "@id": SITE + "/#website", url: SITE + "/", name: "AJ Ferguson" },
      author: personRef(), about: { "@id": PERSON_ID }, inLanguage: "en"
    });
  } else if (isPubs && pubs) {
    const items = pubs.groups.flatMap((g) => g.items).map((item, i) => {
      const work = { "@type": "CreativeWork", name: item.title, author: personRef() };
      if (item.year) work.datePublished = String(item.year);
      if (item.outlet) work.publisher = { "@type": "Organization", name: item.outlet };
      if (item.url) work.url = /^\//.test(item.url) ? SITE + item.url : item.url;
      return { "@type": "ListItem", position: i + 1, item: work };
    });
    block += jsonLd({
      "@context": "https://schema.org", "@type": "CollectionPage", name: "Publications",
      url: SITE + "/publications/", about: { "@id": PERSON_ID },
      mainEntity: { "@type": "ItemList", itemListElement: items }
    });
  } else if (isLibrary) {
    const shelfPath = path.join(root, "library/_shelf.json");
    if (fs.existsSync(shelfPath)) {
      const shelf = JSON.parse(fs.readFileSync(shelfPath, "utf8"));
      const items = shelf.books.map((b, i) => {
        const authors = String(b.author).split(/ and | with /).map((n) => ({ "@type": "Person", name: n.trim() }));
        const book = {
          "@type": "Book",
          name: b.subtitle ? b.title + ": " + b.subtitle : b.title,
          author: authors.length === 1 ? authors[0] : authors
        };
        if (b.year) book.datePublished = String(b.year);
        if (b.publisher) book.publisher = { "@type": "Organization", name: b.publisher };
        return { "@type": "ListItem", position: i + 1, item: book };
      });
      block += jsonLd({
        "@context": "https://schema.org", "@type": "CollectionPage", name: "Library",
        url: SITE + "/library/", description: decodeEntities(metaContent(head, "name", "description")),
        about: { "@id": PERSON_ID },
        mainEntity: { "@type": "ItemList", itemListOrder: "https://schema.org/ItemListOrderAscending", numberOfItems: items.length, itemListElement: items }
      });
    }
  }
  block += END + "\n";

  const at = out.indexOf("</head>");
  out = out.slice(0, at) + block + out.slice(at);

  return out;
}

/* ---------- llms-full.txt ---------- */

function inlineMd(html) {
  let s = html;
  s = s.replace(/<img[^>]*>/g, (m) => {
    const alt = (/alt="([^"]*)"/.exec(m) || [])[1] || "";
    const src = (/src="([^"]*)"/.exec(m) || [])[1] || "";
    return alt ? "![" + decodeEntities(alt) + "](" + src + ")" : "";
  });
  s = s.replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, text) => "[" + inlineMd(text) + "](" + href + ")");
  s = s.replace(/<(strong|b)>([\s\S]*?)<\/\1>/g, (_, t, x) => "**" + inlineMd(x) + "**");
  s = s.replace(/<(em|i)>([\s\S]*?)<\/\1>/g, (_, t, x) => "_" + inlineMd(x) + "_");
  s = s.replace(/<code>([\s\S]*?)<\/code>/g, (_, x) => "BT" + decodeEntities(x.replace(/<[^>]+>/g, "")) + "BT");
  s = s.replace(/<br\s*\/?>/g, "\n");
  return s;
}

function htmlToMarkdown(html) {
  let s = html;
  s = s.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/g, (_, x) => "\n\n" + htmlToMarkdown(x).split("\n").map((l) => (l ? "> " + l : ">")).join("\n") + "\n\n");
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g, (_, n, x) => "\n\n" + "#".repeat(Number(n) + 1) + " " + stripTags(inlineMd(x)) + "\n\n");
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/g, (_, x) => "\n- " + inlineMd(x).replace(/<\/?p[^>]*>/g, "").trim());
  s = s.replace(/<\/?(ul|ol)[^>]*>/g, "\n\n");
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/g, (_, x) => "\n\nBTBTBT\n" + decodeEntities(x.replace(/<[^>]+>/g, "")) + "\nBTBTBT\n\n");
  s = s.replace(/<hr\s*\/?>/g, "\n\n---\n\n");
  s = s.replace(/<\/?(figure|div|section|article|aside)[^>]*>/g, "\n\n");
  s = inlineMd(s);
  s = s.replace(/<p[^>]*>/g, "\n\n").replace(/<\/p>/g, "\n\n");
  s = decodeEntities(s.replace(/<[^>]+>/g, ""));
  s = s.split("BTBTBT").join("BTFENCE").split("BT").join(String.fromCharCode(96)).split("BTFENCE").join(String.fromCharCode(96, 96, 96));
  return s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function mainOf(html) {
  const m = /<main[^>]*>([\s\S]*?)<\/main>/.exec(html);
  return m ? m[1] : "";
}

function pageMarkdown(html) {
  let main = mainOf(html);
  main = main.split('</cite><span class="pub-meta">').join('</cite><br><span class="pub-meta">');
  main = main.split('</a><span class="pub-meta">').join('</a> <span class="pub-meta">');
  main = main.replace(/<p class="mark">[\s\S]*?<\/p>/, "").replace(/<p class="kicker">[\s\S]*?<\/p>/, "").replace(/<p class="end">[\s\S]*?<\/p>/, "");
  main = main.replace(/<h1[^>]*>[\s\S]*?<\/h1>/, "");
  return htmlToMarkdown(main);
}

// A link written as /smoke-test/... only works on the site itself; an agent reading llms-full.txt elsewhere needs the full address.
function absolutize(md) {
  return md
    .replace(/\]\(\s*(\/(?!\/)[^)\s]*)/g, (_, p) => "](" + SITE + p)
    .replace(/\b(href|src)=(["'])(\/(?!\/)[^"']*)\2/gi, (_, a, q, p) => a + "=" + q + SITE + p + q)
    .replace(/^(\s{0,3}\[[^\]]+\]:\s*)(\/(?!\/)\S*)/gm, (_, lead, p) => lead + SITE + p);
}

function renderLlmsFull(root, pages, pubs) {
  const lines = ["# AJ Ferguson", "", "> Personal site of AJ Ferguson: notes, published pieces, and projects. This file holds the text of the pages, for agents. The map of the site is at " + SITE + "/llms.txt.", ""];
  const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
  if (pages.includes("index.html")) lines.push("## Home", "", SITE + "/", "", pageMarkdown(read("index.html")), "");
  const section = (name, files) => {
    if (!files.length) return;
    lines.push("## " + name, "");
    for (const rel of files) {
      const html = read(rel);
      const title = decodeEntities(((/<title>([\s\S]*?)<\/title>/.exec(html) || [])[1] || "")).replace(/ — AJ Ferguson$/, "");
      const date = (/<time[^>]* datetime="(\d{4}-\d{2}-\d{2})/.exec(html) || [])[1] || "";
      lines.push("### " + title, "", SITE + urlForFile(rel) + (date ? " · " + date : ""), "", pageMarkdown(html), "");
    }
  };
  section("SmokeTest", pages.filter((p) => /^smoke-test\/.+/.test(p) && p !== "smoke-test/index.html").sort().reverse());
  if (pubs) {
    lines.push("## Publications", "", SITE + "/publications/", "");
    for (const g of pubs.groups) for (const item of g.items) {
      lines.push("- " + item.title + ". " + item.outlet + ", " + item.year + "." + (item.url ? " " + (/^\//.test(item.url) ? SITE + item.url : item.url) : ""));
    }
    lines.push("");
  }
  if (fs.existsSync(path.join(root, "library/index.html"))) {
    lines.push("## Library", "", SITE + "/library/", "", pageMarkdown(read("library/index.html")), "");
  }
  lines.push("## Contact", "", "Email: aj@aj-ferguson.com", "");
  section("Archive (old blog, 2008 to 2016, kept as written)", pages.filter((p) => /^\d{4}\//.test(p) && !/<title>Moved/.test(read(p))).sort());
  return absolutize(lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()) + "\n";
}

function buildMeta(options) {
  const root = path.resolve((options && options.root) || path.join(__dirname, ".."));
  const check = Boolean(options && options.check);
  const pubsPath = path.join(root, "publications/_list.json");
  const pubs = fs.existsSync(pubsPath) ? JSON.parse(fs.readFileSync(pubsPath, "utf8")) : null;

  const htmlFiles = [];
  walkHtml(root, "", htmlFiles);
  if (fs.existsSync(path.join(root, "404.html"))) htmlFiles.push("404.html");
  htmlFiles.sort();

  const outputs = new Map();
  for (const rel of htmlFiles) {
    const html = fs.readFileSync(path.join(root, rel), "utf8");
    const next = applyMeta(html, rel, root, pubs);
    if (next !== html) outputs.set(rel, next);
  }
  const pages = htmlFiles.filter((rel) => !LIST_PAGES.has(rel) && rel !== "404.html" && !/name="robots" content="noindex/.test(fs.readFileSync(path.join(root, rel), "utf8")));
  const full = renderLlmsFull(root, pages, pubs);
  const fullPath = path.join(root, "llms-full.txt");
  const fullNow = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, "utf8") : null;
  // Always report llms-full.txt as written, like the other generated files, so repeat builds report the same list.
  if (fullNow !== full || !check) outputs.set("llms-full.txt", full);
  const fullChanged = fullNow !== full;

  const diffs = [];
  const written = [];
  for (const [rel, content] of outputs) {
    diffs.push(rel);
    if (!check) {
      written.push(rel);
      fs.writeFileSync(path.join(root, rel), content);
    }
  }
  const realDiffs = diffs.filter((rel) => rel !== "llms-full.txt" || fullChanged);
  if (check && realDiffs.length) throw new Error("generated metadata differs:\n" + diffs.join("\n"));
  return { written: written, diffs: realDiffs };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let check = false;
  let root = path.join(__dirname, "..");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--check") check = true;
    else if (args[i] === "--root") root = path.resolve(args[++i] || "");
    else { console.error("Unknown argument: " + args[i]); process.exit(1); }
  }
  try {
    const result = buildMeta({ root: root, check: check });
    if (check) console.log("Metadata matches.");
    else if (result.written.length) console.log(result.written.join("\n"));
  } catch (err) {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  }
}

module.exports = { stripMeta: stripMeta, buildMeta: buildMeta, applyMeta: applyMeta, htmlToMarkdown: htmlToMarkdown };
