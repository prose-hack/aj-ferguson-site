"use strict";

/*
 * Republish the old blog (2008 to 2016) from the harvested Markdown in archive/src/.
 *
 * - Each post goes to its original address, /YYYY/MM/slug/index.html.
 * - archive/_posts.json lists the published posts. Held posts, and their url-map rows, are not in the repo.
 * - archive/index.html lists the published posts by year.
 * - Old alternate addresses get a small meta-refresh page with a canonical tag.
 * - assets/short-links.js sends old /?p= short links on the home page to the post.
 * AJ text is kept as written. Only link targets that pointed at the old WordPress site are changed.
 * Node libraries only.
 */

const fs = require("node:fs");
const path = require("node:path");
const analytics = require("../assets/analytics.js");

const SITE = "https://aj-ferguson.com";
const PUBLIC_CSP = analytics.publicCsp;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const COLOPHON = "<footer class=\"colophon\"><p>This site counts visits without cookies, ignores Do Not Track and Global Privacy Control, and stores one small flag in this browser when you opt out of counting.</p><p class=\"colo-links\"><a href=\"/publications/\">Publications</a><a href=\"/library/\">Library</a><a href=\"/map/\">Site map</a><a href=\"mailto:aj@aj-ferguson.com\">aj@aj-ferguson.com</a></p></footer>\n";

function escapeHtml(v) {
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function parseFront(text) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, "\n"));
  if (!m) throw new Error("no front matter");
  const data = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2].trim();
    if (v.startsWith(String.fromCharCode(34)) && v.endsWith(String.fromCharCode(34))) {
      try { v = JSON.parse(v); } catch (e) { v = v.slice(1, -1); }
    }
    data[kv[1]] = v;
  }
  return { data: data, body: m[2] };
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === String.fromCharCode(34)) {
        if (text[i + 1] === String.fromCharCode(34)) { field += c; i++; } else q = false;
      } else field += c;
    } else if (c === String.fromCharCode(34)) q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const head = rows.shift();
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] || ""])));
}

function sitePath(url) {
  const m = /^https?:\/\/(?:www\.)?aj-ferguson\.com(\/[^#?]*)?(\?[^#]*)?(#.*)?$/.exec(url);
  if (!m) return null;
  return { path: m[1] || "/", query: m[2] || "", hash: m[3] || "" };
}

function loadManifest(root) {
  return JSON.parse(fs.readFileSync(path.join(root, "archive/_posts.json"), "utf8"));
}

function buildLinkMaps(root, manifest) {
  const rows = parseCsv(fs.readFileSync(path.join(root, "archive/src/url-map.csv"), "utf8"));
  const published = new Map();
  for (const p of manifest.posts) {
    published.set(p.source, p);
    for (const alt of p.also_sources || []) published.set(alt, p);
  }
  const held = new Set((manifest.held || []).map((h) => h.source));
  const pathTo = new Map(); // old path -> { url, held }
  const shortTo = new Map();
  const redirects = [];
  for (const r of rows) {
    const sp = sitePath(r.old_url);
    if (!sp) continue;
    const file = r.harvested_file;
    const post = published.get(file);
    const isHeld = held.has(file);
    if (sp.query && /^\?p=\d+$/.test(sp.query)) {
      const id = sp.query.slice(3);
      if (post) shortTo.set(id, post.url);
      continue;
    }
    if (!file) continue;
    if (post) {
      pathTo.set(sp.path, { url: post.url, held: false });
      if (sp.path !== post.url) redirects.push({ from: sp.path, to: post.url });
    } else if (isHeld) {
      pathTo.set(sp.path, { url: null, held: true });
    }
  }
  return { pathTo: pathTo, shortTo: shortTo, redirects: redirects };
}

function fixHref(url, maps, report) {
  const sp = sitePath(url);
  if (!sp) return url;
  if (/^\/wp-content\/uploads\/.*Por[_-]la[_-]Noche.*\.pdf$/i.test(sp.path)) {
    report.push(url + " -> /publications/pdf/por-la-noche.pdf");
    return "/publications/pdf/por-la-noche.pdf";
  }
  if (sp.query && /^\?p=\d+$/.test(sp.query)) {
    const t = maps.shortTo.get(sp.query.slice(3));
    if (t) { report.push(url + " -> " + t); return t + sp.hash; }
    return url;
  }
  const hit = maps.pathTo.get(sp.path.endsWith("/") ? sp.path : sp.path + "/");
  if (hit && hit.url) {
    if (hit.url !== sp.path || /^http:\/\//.test(url) || /^https:\/\/aj-ferguson/.test(url)) report.push(url + " -> " + hit.url);
    return hit.url + sp.hash;
  }
  if (hit && hit.held) {
    report.push(url + " -> /archive/ (points to a held post)");
    return "/archive/";
  }
  report.push(url + " -> unchanged (old site address with no match)");
  return url;
}

function safeHref(url) {
  if (/^\/[a-z0-9]/i.test(url) || url.startsWith("/#")) return url;
  if (/^https?:\/\/[^\s<>"]+$/i.test(url)) return url;
  if (/^#[^\s]*$/.test(url)) return url;
  return null;
}

function renderInline(src, ctx) {
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src[i] === "[") {
      const close = src.indexOf("](", i);
      if (close > i) {
        const end = src.indexOf(")", close + 2);
        if (end > close) {
          const text = src.slice(i + 1, close);
          const url = src.slice(close + 2, end).trim();
          const href = safeHref(fixHref(url, ctx.maps, ctx.report));
          const inner = renderInline(text, ctx);
          out += href ? "<a href=\"" + escapeHtml(href) + "\">" + inner + "</a>" : inner;
          i = end + 1;
          continue;
        }
      }
    }
    if (src.startsWith("**", i)) {
      const end = src.indexOf("**", i + 2);
      if (end > i + 1) {
        out += "<strong>" + renderInline(src.slice(i + 2, end), ctx) + "</strong>";
        i = end + 2;
        continue;
      }
    }
    if (src[i] === "*" && src[i + 1] !== "*" && src[i + 1] !== " ") {
      const end = src.indexOf("*", i + 1);
      if (end > i + 1) {
        out += "<em>" + renderInline(src.slice(i + 1, end), ctx) + "</em>";
        i = end + 1;
        continue;
      }
    }
    out += escapeHtml(src[i]);
    i++;
  }
  return out;
}

let lastHeading = 1;

function renderBlock(block, ctx) {
  const lines = block.split("\n");
  if (lines.length === 1 && /^\*\*\*$/.test(lines[0].trim())) return "<hr>";
  if (lines.every((l) => /^[-*] /.test(l))) {
    return "<ul>\n" + lines.map((l) => "<li>" + renderInline(l.slice(2), ctx) + "</li>").join("\n") + "\n</ul>";
  }
  if (lines.every((l) => /^\d+\. /.test(l))) {
    return "<ol>\n" + lines.map((l) => "<li>" + renderInline(l.replace(/^\d+\. /, ""), ctx) + "</li>").join("\n") + "\n</ol>";
  }
  const h = /^(#{2,6}) (.*)$/.exec(lines[0]);
  if (h) {
    // Keep AJ's heading levels, but never skip a level (h2 then h4).
    let level = Math.min(6, h[1].length - 1);
    if (level > lastHeading + 1) level = lastHeading + 1;
    lastHeading = level;
    const rest = [h[2]].concat(lines.slice(1));
    return "<h" + level + ">" + rest.map((l) => renderInline(l, ctx)).join("<br>\n") + "</h" + level + ">";
  }
  return "<p>" + lines.map((l) => renderInline(l, ctx)).join("<br>\n") + "</p>";
}

function renderBody(body, ctx) {
  lastHeading = 1;
  let text = body.trim();
  text = text.replace(/^# .*\n/, "");
  return text.trim().split(/\n{2,}/).map((b) => renderBlock(b.trim(), ctx)).join("\n");
}

function longDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return MONTHS[Number(m[2]) - 1] + " " + Number(m[3]) + ", " + m[1];
}

function pageShell(o) {
  return "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
    + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
    + "<title>" + escapeHtml(o.title) + " — AJ Ferguson</title>\n"
    + "<meta name=\"description\" content=\"" + escapeHtml(o.description) + "\">\n"
    + "<meta name=\"referrer\" content=\"same-origin\">\n"
    + "<meta http-equiv=\"Content-Security-Policy\" content=\"" + PUBLIC_CSP + "\">\n"
    + "<link rel=\"icon\" href=\"/assets/favicon.svg\" type=\"image/svg+xml\">\n"
    + "<link rel=\"apple-touch-icon\" href=\"/assets/apple-touch-icon.png\">\n"
    + "<link rel=\"preload\" href=\"/assets/fonts/cormorant-garamond-400.woff2\" as=\"font\" type=\"font/woff2\" crossorigin>\n"
    + "<link rel=\"stylesheet\" href=\"/assets/site.css\">\n"
    + "<link rel=\"canonical\" href=\"" + SITE + o.url + "\">\n"
    + "<meta property=\"og:title\" content=\"" + escapeHtml(o.title) + " — AJ Ferguson\">\n"
    + "<meta property=\"og:description\" content=\"" + escapeHtml(o.description) + "\">\n"
    + "<meta property=\"og:type\" content=\"" + (o.article ? "article" : "website") + "\">\n"
    + "<meta property=\"og:url\" content=\"" + SITE + o.url + "\">\n"
    + "<meta property=\"og:image\" content=\"" + SITE + "/assets/og/name-card.png\">\n"
    + "<meta property=\"og:image:alt\" content=\"AJ Ferguson\">\n"
    + (o.marker || "")
    + "</head>\n<body class=\"page\">\n"
    + "<a class=\"skip\" href=\"#content\">Skip to content</a>\n"
    + "<button class=\"burger\" type=\"button\" aria-label=\"Menu\" aria-expanded=\"false\" aria-controls=\"site-nav\"><span></span><span></span><span></span></button>\n"
    + "<nav id=\"site-nav\" inert aria-hidden=\"true\"><ul>\n<li><a href=\"/smoke-test/\">SmokeTest</a></li>\n</ul></nav>\n"
    + o.main
    + COLOPHON
    + "<script src=\"/assets/menu.js\"></script>\n"
    + "<script src=\"/assets/analytics.js\"></script>\n"
    + "<script data-goatcounter=\"https://aj-ferguson.goatcounter.com/count\" src=\"https://gc.zgo.at/count.js\"></script>\n"
    + "<script src=\"/assets/visit-log.js\" data-endpoint=\"https://log.aj-ferguson.com/v\"></script>\n"
    + "</body>\n</html>\n";
}

function plainText(body) {
  return body.replace(/^# .*\n/, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*#]/g, "").replace(/\s+/g, " ").trim();
}

function renderPost(post, body, ctx) {
  const text = plainText(body);
  const desc = text.length > 155 ? text.slice(0, 152).replace(/\s+\S*$/, "") + "..." : text;
  const year = post.date.slice(0, 4);
  const main = "<main id=\"content\" class=\"post column archived\">\n"
    + "<p class=\"mark\"><a href=\"/\">AJ Ferguson</a></p>\n"
    + "<p class=\"kicker\"><a href=\"/archive/\">Archive</a></p>\n"
    + "<h1>" + escapeHtml(post.title) + "</h1>\n"
    + "<p class=\"archived-line\">Archived from " + year + " · originally published <time datetime=\"" + post.date + "\">" + longDate(post.date) + "</time></p>\n"
    + "<div class=\"prose voice-author\">\n" + renderBody(body, ctx) + "\n</div>\n"
    + "<p class=\"end\"><a href=\"/archive/\">Back to the Archive</a></p>\n"
    + "</main>\n";
  return pageShell({
    title: post.title, description: desc || post.title, url: post.url, article: true, main: main,
    marker: "<!-- site-map: section=\"Archive\" title=\"" + escapeHtml(post.title).replace(/--/g, "-") + "\" order=\"" + post.order + "\" -->\n"
  });
}

function renderArchive(posts) {
  const years = [];
  for (const p of posts) {
    const y = p.date.slice(0, 4);
    let g = years.find((x) => x.year === y);
    if (!g) { g = { year: y, posts: [] }; years.push(g); }
    g.posts.push(p);
  }
  const body = years.map((g) => "<h2 id=\"y" + g.year + "\">" + g.year + "</h2>\n<ul class=\"archive-list\">\n"
    + g.posts.map((p) => "<li><a href=\"" + p.url + "\">" + escapeHtml(p.title) + "</a> <time datetime=\"" + p.date + "\">" + longDate(p.date) + "</time></li>").join("\n")
    + "\n</ul>").join("\n");
  const main = "<main id=\"content\" class=\"column archive-page\">\n"
    + "<p class=\"mark\"><a href=\"/\">AJ Ferguson</a></p>\n"
    + "<h1>Archive</h1>\n"
    + "<p class=\"archive-lede\">Old blog, 2008 to 2016, kept as written.</p>\n"
    + body + "\n"
    + "</main>\n";
  return pageShell({
    title: "Archive", description: "Old blog, 2008 to 2016, kept as written.", url: "/archive/", main: main,
    marker: "<!-- site-map: section=\"Archive\" title=\"Archive\" summary=\"Old blog, 2008 to 2016, kept as written.\" order=\"0\" -->\n"
  });
}

function renderRedirect(to) {
  return "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
    + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
    + "<title>Moved — AJ Ferguson</title>\n"
    + "<meta name=\"robots\" content=\"noindex\">\n"
    + "<link rel=\"canonical\" href=\"" + SITE + to + "\">\n"
    + "<meta http-equiv=\"refresh\" content=\"0; url=" + to + "\">\n"
    + "<meta http-equiv=\"Content-Security-Policy\" content=\"" + PUBLIC_CSP + "\">\n"
    + "<link rel=\"icon\" href=\"/assets/favicon.svg\" type=\"image/svg+xml\">\n"
    + "<link rel=\"stylesheet\" href=\"/assets/site.css\">\n"
    + "</head>\n<body class=\"page missing\">\n"
    + "<main id=\"content\" class=\"column\">\n<p class=\"mark\"><a href=\"/\">AJ Ferguson</a></p>\n"
    + "<h1>This post moved.</h1>\n"
    + "<p class=\"end\"><a href=\"" + to + "\">Go to the post</a><a href=\"/archive/\">Archive</a></p>\n"
    + "</main>\n</body>\n</html>\n";
}

function renderShortLinks(shortTo) {
  const ids = Array.from(shortTo.keys()).sort((a, b) => Number(a) - Number(b));
  return "// Old WordPress short links, /?p=ID, land on the home page. Send the known ones to the post.\n"
    + "(function () {\n  var map = {\n"
    + ids.map((id) => "    \"" + id + "\": \"" + shortTo.get(id) + "\"").join(",\n")
    + "\n  };\n  var m = /[?&]p=(\\d+)(?:&|$)/.exec(window.location.search);\n  if (m && Object.prototype.hasOwnProperty.call(map, m[1])) {\n    window.location.replace(map[m[1]]);\n  }\n})();\n";
}

function buildArchive(options) {
  const root = path.resolve((options && options.root) || path.join(__dirname, ".."));
  const check = Boolean(options && options.check);
  if (!fs.existsSync(path.join(root, "archive/_posts.json"))) return { written: [], report: [] };
  const manifest = loadManifest(root);
  const maps = buildLinkMaps(root, manifest);
  const report = [];
  const files = new Map();
  const posts = manifest.posts.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  posts.forEach((p, i) => { p.order = i + 1; });
  for (const p of posts) {
    const src = fs.readFileSync(path.join(root, "archive/src", p.source), "utf8");
    const parsed = parseFront(src);
    const ctx = { maps: maps, report: report };
    files.set(p.url.slice(1) + "index.html", renderPost(p, parsed.body, ctx));
  }
  files.set("archive/index.html", renderArchive(posts));
  for (const r of maps.redirects) files.set(r.from.slice(1) + "index.html", renderRedirect(r.to));
  files.set("assets/short-links.js", renderShortLinks(maps.shortTo));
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
  if (check && diffs.length) throw new Error("generated archive files differ:\n" + diffs.join("\n"));
  return { written: written, report: report, redirects: maps.redirects, short: maps.shortTo };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  try {
    const r = buildArchive({ check: check });
    if (check) console.log("Archive pages match.");
    else console.log(r.written.join("\n"));
    if (args.includes("--report")) console.log(r.report.join("\n"));
  } catch (err) {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  }
}

module.exports = { buildArchive: buildArchive };
