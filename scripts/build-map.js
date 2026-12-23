"use strict";

/*
 * Build the site map for people and for machines.
 *
 * Reads:
 *   - every public index.html, which may carry one line of front matter:
 *       <!-- site-map: section="Site" title="Now" summary="One line." order="2" -->
 *     A page with no such line and no index.md beside it is still listed, under
 *     Pages, by the <title> it carries. Add the line to place and describe it.
 *   - a page with <meta name="robots" content="noindex..."> is left out.
 *   - Now posts come from posts.json (written by build-now.js).
 *   - publications come from publications/_list.json.
 *
 * Writes: publications/index.html, map/index.html, llms.txt, sitemap.xml,
 * and the quiet footer links on every public page that has the colophon.
 * Node's own libraries only. No packages.
 */

const fs = require("node:fs");
const path = require("node:path");
const analytics = require("../assets/analytics.js");

const SITE = "https://aj-ferguson.com";
const PUBLIC_CSP = analytics.publicCsp;
const SKIP_DIRS = new Set([".git", ".github", "admin", "cms", "assets", "scripts", "test", "node_modules"]);
const COLOPHON_TEXT = "This site counts visits without cookies, ignores Do Not Track and Global Privacy Control, and stores one small flag in this browser when you opt out of counting.";
const FOOTER_LINKS = '<p class="colo-links"><a href="/publications/">Publications</a><a href="/library/">Library</a><a href="/map/">Site map</a><a href="mailto:aj@aj-ferguson.com">aj@aj-ferguson.com</a></p>';
const OLD_FOOTER_LINKS = '<p class="colo-links"><a href="/publications/">Publications</a><a href="/map/">Site map</a></p>';
const PREV_FOOTER_LINKS = '<p class="colo-links"><a href="/publications/">Publications</a><a href="/library/">Library</a><a href="/map/">Site map</a></p>';
const SECTION_ORDER = ["Site", "SmokeTest", "Publications", "Archive", "Pages"];

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeEntities(value) {
  return String(value)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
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

function readMarker(html) {
  const match = /<!--\s*site-map:([\s\S]*?)-->/.exec(html);
  if (!match) return null;
  const fields = {};
  const re = /([a-z]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(match[1]))) fields[m[1]] = decodeEntities(m[2]).trim();
  return fields;
}

function pageTitle(html) {
  const m = /<title>([\s\S]*?)<\/title>/i.exec(html);
  if (!m) return "";
  return decodeEntities(m[1]).replace(/\s+/g, " ").replace(/\s+[—-]\s+AJ Ferguson\s*$/, "").trim();
}

function isNoindex(html) {
  return /<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html);
}

function urlForFile(rel) {
  return "/" + rel.replace(/index\.html$/, "");
}

function isNowPost(url) {
  return /^\/smoke-test\/\d{4}\/\d{2}\/\d{2}\/[a-z0-9-]+\/$/.test(url);
}

function loadPosts(root) {
  const data = JSON.parse(fs.readFileSync(path.join(root, "posts.json"), "utf8"));
  return Array.isArray(data.posts) ? data.posts : [];
}

function loadPublications(root) {
  const file = path.join(root, "publications/_list.json");
  if (!fs.existsSync(file)) return null;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error("publications/_list.json is not valid JSON");
  }
  if (!data || !Array.isArray(data.groups)) throw new Error("publications/_list.json needs a groups array");
  for (const group of data.groups) {
    if (!Array.isArray(group.items)) throw new Error("a publications group needs an items array");
    for (const item of group.items) {
      if (!item.title || !item.outlet || !item.year) throw new Error("a publication needs a title, an outlet, and a year");
      for (const link of [item.url].concat((item.files || []).map((f) => f.url))) {
        if (link && !/^(https:\/\/|\/[a-z0-9])/.test(link)) throw new Error("a publication link is not https or a site path: " + item.title);
      }
    }
  }
  return data;
}

function discoverPages(root, posts) {
  const files = [];
  walkHtml(root, "", files);
  const postUrls = new Set(posts.map((p) => p.url));
  const pages = [];
  for (const rel of files.sort()) {
    const url = urlForFile(rel);
    if (isNowPost(url) || postUrls.has(url)) continue;
    const html = fs.readFileSync(path.join(root, rel), "utf8");
    if (isNoindex(html)) continue;
    const marker = readMarker(html) || {};
    if (marker.listed === "no") continue;
    const title = marker.title || pageTitle(html) || url;
    pages.push({
      file: rel,
      url: url,
      title: title,
      section: marker.section || (url === "/" ? "Site" : url === "/smoke-test/" ? "SmokeTest" : "Pages"),
      summary: marker.summary || "",
      order: marker.order != null && marker.order !== "" ? Number(marker.order) : 100
    });
  }
  return pages;
}

function groupSections(pages) {
  const sections = new Map();
  for (const page of pages) {
    if (!sections.has(page.section)) sections.set(page.section, []);
    sections.get(page.section).push(page);
  }
  for (const list of sections.values()) {
    list.sort((a, b) => (a.order - b.order) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
  }
  const names = Array.from(sections.keys()).sort((a, b) => {
    const ia = SECTION_ORDER.indexOf(a);
    const ib = SECTION_ORDER.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return names.map((name) => ({ name: name, pages: sections.get(name) }));
}

function head(title, description, url, extra) {
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + "<title>" + escapeHtml(title) + " — AJ Ferguson</title>\n"
    + '<meta name="description" content="' + escapeHtml(description) + '">\n'
    + '<meta name="referrer" content="same-origin">\n'
    + '<meta http-equiv="Content-Security-Policy" content="' + PUBLIC_CSP + '">\n'
    + '<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">\n'
    + '<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">\n'
    + '<link rel="preload" href="/assets/fonts/cormorant-garamond-400.woff2" as="font" type="font/woff2" crossorigin>\n'
    + '<link rel="stylesheet" href="/assets/site.css">\n'
    + '<link rel="alternate" type="application/atom+xml" title="AJ Ferguson — SmokeTest" href="/feed.xml">\n'
    + '<meta property="og:title" content="' + escapeHtml(title) + ' — AJ Ferguson">\n'
    + '<meta property="og:description" content="' + escapeHtml(description) + '">\n'
    + '<meta property="og:type" content="website">\n'
    + '<meta property="og:url" content="' + SITE + url + '">\n'
    + '<meta property="og:image" content="' + SITE + '/assets/og/name-card.png">\n'
    + '<meta property="og:image:alt" content="AJ Ferguson">\n'
    + (extra || "")
    + "</head>\n<body class=\"page\">\n"
    + '<a class="skip" href="#content">Skip to content</a>\n'
    + '<button class="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-nav"><span></span><span></span><span></span></button>\n'
    + '<nav id="site-nav" inert aria-hidden="true"><ul>\n'
    + '<li><a href="/smoke-test/">SmokeTest</a></li>\n'
    + "</ul></nav>\n";
}

function foot() {
  return '<footer class="colophon"><p>' + COLOPHON_TEXT + "</p>" + FOOTER_LINKS + "</footer>\n"
    + '<script src="/assets/menu.js"></script>\n'
    + '<script src="/assets/analytics.js"></script>\n'
    + '<script data-goatcounter="https://aj-ferguson.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>\n'
    + '<script src="/assets/visit-log.js" data-endpoint="https://log.aj-ferguson.com/v"></script>\n'
    + "</body>\n</html>\n";
}

function linkAttrs(url) {
  return /^https:\/\//.test(url) ? ' rel="noreferrer noopener"' : "";
}

function loadLibrary(root) {
  const file = path.join(root, "library/_shelf.json");
  if (!fs.existsSync(file)) return null;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error("library/_shelf.json is not valid JSON");
  }
  if (!data || !Array.isArray(data.books)) throw new Error("library/_shelf.json needs a books array");
  for (const b of data.books) {
    if (!b.title || !b.author || !b.year) throw new Error("a library book needs a title, an author, and a year");
  }
  return data;
}

const LIBRARY_DESCRIPTION = "A living shelf of books AJ Ferguson has named, from Tim Etchells and Hubert Selby Jr. to Denis Dutton, with publication details.";

function bookName(b) {
  return b.subtitle ? b.title + ": " + b.subtitle : b.title;
}

function renderLibrary(lib, root) {
  const items = lib.books.map((b) => {
    const title = "<cite>" + escapeHtml(b.title) + (b.subtitle ? ": " + escapeHtml(b.subtitle) : "") + "</cite>";
    const meta = [escapeHtml(b.author), b.publisher ? escapeHtml(b.publisher) : "", escapeHtml(b.year)].filter(Boolean).join(" · ");
    return "<li>" + title + '<span class="pub-meta">' + meta + "</span></li>";
  }).join("\n");
  const archive = fs.existsSync(path.join(root, "archive/index.html"));
  return head("Library", LIBRARY_DESCRIPTION, "/library/",
    '<!-- site-map: section="Site" title="Library" summary="A living shelf of books AJ Ferguson has named." order="3.5" -->\n')
    + '<main id="content" class="column pubs-page library-page">\n'
    + '<p class="mark"><a href="/">AJ Ferguson</a></p>\n'
    + "<h1>Library</h1>\n"
    + '<p class="lede">A living shelf of books AJ Ferguson has named. It will grow, and notes may be added later.</p>\n'
    + '<ol class="pubs shelf">\n' + items + "\n</ol>\n"
    + (archive
      ? '<h2>From the archive</h2>\n<ul class="pubs">\n<li><a href="/2009/07/figuring-out-whats-in-my-library-and-why/">Figuring Out What\u2019s in My Library and Why</a><span class="pub-meta">2009</span></li>\n<li><a href="/2015/03/books-worth-looking-into/">Books worth Looking Into</a><span class="pub-meta">2015</span></li>\n</ul>\n'
      : "")
    + '<p class="end"><a href="/publications/">Publications</a><a href="/map/">Site map</a></p>\n'
    + "</main>\n"
    + foot();
}

function renderPublications(pubs, root) {
  const groups = pubs.groups.map((group) => {
    const items = group.items.map((item) => {
      const title = item.url
        ? '<a href="' + escapeHtml(item.url) + '"' + linkAttrs(item.url) + ">" + escapeHtml(item.title) + "</a>"
        : escapeHtml(item.title);
      const extra = (item.files || []).map((f) => '<a href="' + escapeHtml(f.url) + '"' + linkAttrs(f.url) + ">" + escapeHtml(f.label) + "</a>");
      const meta = [escapeHtml(item.outlet), escapeHtml(item.year)].concat(extra).join(" · ");
      return "<li>" + title + '<span class="pub-meta">' + meta + "</span></li>";
    }).join("\n");
    const heading = group.name ? "<h2>" + escapeHtml(group.name) + "</h2>\n" : "";
    return heading + '<ul class="pubs">\n' + items + "\n</ul>";
  }).join("\n");
  return head("Publications", "Published pieces by AJ Ferguson.", "/publications/",
    '<!-- site-map: section="Site" title="Publications" summary="Published pieces, with the outlet, the year, and a link." order="3" -->\n')
    + '<main id="content" class="column pubs-page">\n'
    + '<p class="mark"><a href="/">AJ Ferguson</a></p>\n'
    + "<h1>Publications</h1>\n"
    + groups + "\n"
    + '<p class="end"><a href="/map/">Site map</a>' + (fs.existsSync(path.join(root, "archive/index.html")) ? '<a href="/archive/">Archive</a>' : "") + '</p>\n'
    + "</main>\n"
    + foot();
}

function renderMap(sections, posts, pubs, root) {
  const parts = [];
  for (const section of sections) {
    const items = section.pages.map((page) => {
      const sum = page.summary ? ' <span class="map-sum">' + escapeHtml(page.summary) + "</span>" : "";
      return '<li><a href="' + escapeHtml(page.url) + '">' + escapeHtml(page.title) + "</a>" + sum + "</li>";
    }).join("\n");
    parts.push("<h2>" + escapeHtml(section.name) + "</h2>\n<ul class=\"map-list\">\n" + items + "\n</ul>");
    if (section.name === "SmokeTest" && posts.length) {
      const postItems = posts.map((post) => '<li><a href="' + escapeHtml(post.url) + '">' + escapeHtml(post.title) + '</a> <time datetime="' + escapeHtml(post.date) + '">' + escapeHtml(post.date) + "</time></li>").join("\n");
      parts.push('<ul class="map-list map-notes">\n' + postItems + "\n</ul>");
    }
  }
  if (!sections.some((s) => s.name === "SmokeTest")) {
    const postItems = posts.map((post) => '<li><a href="' + escapeHtml(post.url) + '">' + escapeHtml(post.title) + '</a> <time datetime="' + escapeHtml(post.date) + '">' + escapeHtml(post.date) + "</time></li>").join("\n");
    parts.push('<h2>SmokeTest</h2>\n<ul class="map-list">\n<li><a href="/smoke-test/">SmokeTest</a></li>\n' + postItems + "\n</ul>");
  }
  if (pubs) {
    const pubItems = pubs.groups.flatMap((g) => g.items).map((item) => {
      const t = item.url
        ? '<a href="' + escapeHtml(item.url) + '"' + linkAttrs(item.url) + ">" + escapeHtml(item.title) + "</a>"
        : escapeHtml(item.title);
      return "<li>" + t + ' <span class="map-sum">' + escapeHtml(item.outlet) + ", " + escapeHtml(item.year) + "</span></li>";
    }).join("\n");
    const pdfItems = pdfArchive(root).map((pdf) => '<li><a href="' + escapeHtml(pdf) + '">' + escapeHtml(pdf.split("/").pop()) + '</a> <span class="map-sum">PDF</span></li>').join("\n");
    parts.push('<h2>Publications</h2>\n<ul class="map-list">\n<li><a href="/publications/">Publications</a></li>\n' + pubItems + (pdfItems ? "\n" + pdfItems : "") + "\n</ul>");
  }
  parts.push('<h2>For machines</h2>\n<ul class="map-list">\n'
    + '<li><a href="/llms.txt">llms.txt</a> <span class="map-sum">A plain-text map for AI agents.</span></li>\n'
    + '<li><a href="/sitemap.xml">sitemap.xml</a> <span class="map-sum">The list of pages for search engines.</span></li>\n'
    + '<li><a href="/feed.xml">Feed</a> <span class="map-sum">SmokeTest notes as Atom.</span></li>\n'
    + "</ul>");
  return head("Site map", "Every page on aj-ferguson.com.", "/map/",
    '<!-- site-map: section="Site" title="Site map" summary="Every page on this site." order="4" -->\n')
    + '<main id="content" class="column map-page">\n'
    + '<p class="mark"><a href="/">AJ Ferguson</a></p>\n'
    + "<h1>Site map</h1>\n"
    + parts.join("\n") + "\n"
    + "</main>\n"
    + foot();
}

function renderLlms(sections, posts, pubs, root) {
  const lines = ["# AJ Ferguson", "", "> Personal site of AJ Ferguson: notes, published pieces, and projects.", ""];
  for (const section of sections) {
    lines.push("## " + section.name, "");
    for (const page of section.pages) {
      lines.push("- [" + page.title + "](" + SITE + page.url + ")" + (page.summary ? ": " + page.summary : ""));
    }
    if (section.name !== "SmokeTest") lines.push("");
    if (section.name === "SmokeTest") {
      for (const post of posts) {
        const sub = typeof post.subtitle === "string" ? post.subtitle.trim() : "";
        lines.push("- [" + post.title + "](" + SITE + post.url + "): " + post.date + (sub ? ". " + sub : "."));
      }
      lines.push("");
    }
  }
  if (pubs) {
    lines.push("## Publications", "");
    lines.push("- [Publications](" + SITE + "/publications/): Published pieces by AJ Ferguson.");
    for (const pdf of pdfArchive(root)) lines.push("- [" + pdf.split("/").pop() + "](" + SITE + pdf + "): PDF.");
    for (const item of pubs.groups.flatMap((g) => g.items)) {
      const target = !item.url ? SITE + "/publications/" : (item.url.charAt(0) == "/" ? SITE + item.url : item.url);
      lines.push("- [" + item.title + "](" + target + "): " + item.outlet + ", " + item.year + ".");
    }
    lines.push("");
  }
  lines.push("## Contact", "", "- Email: aj@aj-ferguson.com", "");
  lines.push("## Optional", "", "- [Feed](" + SITE + "/feed.xml): SmokeTest notes as Atom.", "- [Full text](" + SITE + "/llms-full.txt): The text of the pages, in Markdown, in one file.", "- [Sitemap](" + SITE + "/sitemap.xml): Every page, for search engines.", "");
  return lines.join("\n");
}

// PDFs kept in publications/pdf/ (the PDF archive).
function pdfArchive(root) {
  const dir = path.join(root, "publications/pdf");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /\.pdf$/i.test(f)).sort().map((f) => "/publications/pdf/" + f);
}

function renderSitemap(sections, posts, pubs, newestPost, root) {
  const entries = [];
  const seen = new Set();
  const add = (loc, lastmod) => {
    if (seen.has(loc)) return;
    seen.add(loc);
    entries.push({ loc: loc, lastmod: lastmod });
  };
  for (const section of sections) {
    for (const page of section.pages) add(SITE + page.url, page.url === "/" || page.url === "/smoke-test/" ? newestPost : "");
  }
  for (const post of posts) add(SITE + post.url, post.date);
  if (pubs) add(SITE + "/publications/", pubs.updated || "");
  for (const pdf of pdfArchive(root)) add(SITE + pdf, "");
  add(SITE + "/map/", "");
  return '<?xml version="1.0" encoding="utf-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + entries.map((e) => "  <url><loc>" + escapeHtml(e.loc) + "</loc>" + (e.lastmod ? "<lastmod>" + e.lastmod + "</lastmod>" : "") + "</url>").join("\n")
    + "\n</urlset>\n";
}

function withFooterLinks(html) {
  if (!html.includes('<footer class="colophon">')) return html;
  if (html.includes('class="colo-links"')) {
    return html.split(PREV_FOOTER_LINKS).join(FOOTER_LINKS).split(OLD_FOOTER_LINKS).join(FOOTER_LINKS);
  }
  return html.replace('<footer class="colophon"><p>' + COLOPHON_TEXT + "</p></footer>",
    '<footer class="colophon"><p>' + COLOPHON_TEXT + "</p>" + FOOTER_LINKS + "</footer>");
}

function buildMap(options) {
  const root = path.resolve((options && options.root) || path.join(__dirname, ".."));
  const check = Boolean(options && options.check);
  const posts = loadPosts(root);
  const pubs = loadPublications(root);
  const lib = loadLibrary(root);
  const files = new Map();

  if (pubs) files.set("publications/index.html", renderPublications(pubs, root));
  if (lib) files.set("library/index.html", renderLibrary(lib, root));
  files.set("map/index.html", "");

  // Pages are discovered from what is on disk plus what this build writes.
  const diskPages = discoverPages(root, posts);
  const byUrl = new Map(diskPages.map((p) => [p.url, p]));
  for (const [rel, content] of files) {
    if (!content) continue;
    const url = urlForFile(rel);
    const marker = readMarker(content) || {};
    byUrl.set(url, { file: rel, url: url, title: marker.title || pageTitle(content), section: marker.section || "Pages", summary: marker.summary || "", order: marker.order ? Number(marker.order) : 100 });
  }
  const mapMarker = { section: "Site", title: "Site map", summary: "Every page on this site.", order: 4 };
  byUrl.set("/map/", { file: "map/index.html", url: "/map/", title: mapMarker.title, section: mapMarker.section, summary: mapMarker.summary, order: mapMarker.order });
  // The home page and the Now index are always listed, even in a fixture that lacks them.
  if (!byUrl.has("/") && posts.length) byUrl.set("/", { file: "index.html", url: "/", title: "Home", section: "Site", summary: "The front page.", order: 1 });
  if (!byUrl.has("/smoke-test/") && posts.length) byUrl.set("/smoke-test/", { file: "smoke-test/index.html", url: "/smoke-test/", title: "SmokeTest", section: "SmokeTest", summary: "Short notes, newest first.", order: 1 });
  const pages = Array.from(byUrl.values());
  const sections = groupSections(pages);
  const newestPost = posts.length ? posts[0].date : "";

  files.set("map/index.html", renderMap(sections, posts, pubs, root));
  files.set("llms.txt", renderLlms(sections, posts, pubs, root));
  files.set("sitemap.xml", renderSitemap(sections, posts, pubs, newestPost, root));

  // Footer links on every public page with the colophon, including pages added later.
  const htmlFiles = [];
  walkHtml(root, "", htmlFiles);
  if (fs.existsSync(path.join(root, "404.html"))) htmlFiles.push("404.html");
  for (const rel of htmlFiles) {
    if (files.has(rel)) continue;
    const html = fs.readFileSync(path.join(root, rel), "utf8");
    const next = withFooterLinks(html);
    if (next !== html) files.set(rel, next);
  }

  const diffs = [];
  const written = [];
  for (const [rel, content] of files) {
    const full = path.join(root, rel);
    const current = fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
    if (require("./build-meta.js").stripMeta(current) !== content) diffs.push(rel);
    if (!check) {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
      written.push(rel);
    }
  }
  if (check && diffs.length) throw new Error("generated site map files differ:\n" + diffs.join("\n"));
  // Discoverability metadata (canonical, cards, JSON-LD, rel=me, microformats) and llms-full.txt.
  const meta = require("./build-meta.js").buildMeta({ root: root, check: check });
  return { written: written.concat(meta.written), diffs: diffs.concat(meta.diffs) };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let check = false;
  let root = path.join(__dirname, "..");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--check") check = true;
    else if (args[i] === "--root") root = path.resolve(args[++i] || "");
    else {
      console.error("Unknown argument: " + args[i]);
      process.exit(1);
    }
  }
  try {
    const result = buildMap({ root: root, check: check });
    if (check) console.log("Site map files match.");
    else if (result.written.length) console.log(result.written.join("\n"));
  } catch (err) {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  }
}

module.exports = { buildMap: buildMap };
