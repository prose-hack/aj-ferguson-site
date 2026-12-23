"use strict";

/*
 * Build the SmokeTest journal from Markdown sources plus smoke-test/_manual.json.
 * House Rules stays a hand-written page. This script never rewrites it.
 * Node's own libraries only. No packages.
 */

const fs = require("node:fs");
const path = require("node:path");
const cal = require("../assets/calendar.js");
const analytics = require("../assets/analytics.js");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PUBLIC_CSP = analytics.publicCsp;
const COLOPHON = '<footer class="colophon"><p>This site counts visits without cookies, ignores Do Not Track and Global Privacy Control, and stores one small flag in this browser when you opt out of counting.</p><p class="colo-links"><a href="/publications/">Publications</a><a href="/library/">Library</a><a href="/map/">Site map</a><a href="mailto:aj@aj-ferguson.com">aj@aj-ferguson.com</a></p></footer>\n';
const COUNT_SCRIPTS = '<script src="/assets/analytics.js"></script>\n'
  + '<script data-goatcounter="https://aj-ferguson.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>\n'
  + '<script src="/assets/visit-log.js" data-endpoint="https://log.aj-ferguson.com/v"></script>\n';
const PRELOAD_400 = '<link rel="preload" href="/assets/fonts/cormorant-garamond-400.woff2" as="font" type="font/woff2" crossorigin>\n';
const ICONS = '<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">\n'
  + '<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">\n';
const COLUMN_WIDTH_PX = 690;
const smallImageNotes = new Set();
const MD_RE = /^(\d{4})\/(\d{2})\/(\d{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/index\.md$/;
const HTML_RE = /^(\d{4})\/(\d{2})\/(\d{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/index\.html$/;

function escapeHtml(value) {
  return cal.escapeHtml(value);
}

function formatDate(iso) {
  const parsed = cal.parseISODate(iso);
  if (!parsed) throw new Error("bad date " + iso);
  return parsed.d + " " + MONTHS[parsed.m - 1] + " " + parsed.y;
}

function publicDescription(post) {
  const subtitle = typeof post.subtitle === "string" ? post.subtitle.trim() : "";
  if (subtitle) return subtitle;
  return "A note from AJ Ferguson, " + formatDate(post.date) + ".";
}

function safeHref(url) {
  const local = cal.safeUrl(url);
  if (local) return local;
  if (typeof url !== "string") return null;
  if (!/^https:\/\/[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+$/.test(url)) return null;
  if (/[<>\s\\]/.test(url)) return null;
  return url;
}

function parseDestination(inside) {
  let rest = inside.trim();
  if (!rest || /[\n<>]/.test(rest)) return null;
  let url = "";
  if (rest[0] === "<") {
    const end = rest.indexOf(">");
    if (end < 1) return null;
    url = rest.slice(1, end).trim();
    rest = rest.slice(end + 1).trim();
  } else {
    const titleAt = rest.search(/\s+["']/);
    if (titleAt === -1) {
      if (/\s/.test(rest)) return null;
      url = rest;
      rest = "";
    } else {
      url = rest.slice(0, titleAt);
      rest = rest.slice(titleAt).trim();
    }
  }
  let title = "";
  if (rest) {
    const quote = rest[0];
    if ((quote !== '"' && quote !== "'") || rest.length < 2 || rest[rest.length - 1] !== quote) return null;
    if (rest.indexOf(quote, 1) !== rest.length - 1) return null;
    title = rest.slice(1, -1);
  }
  if (!url || /[\s<>]/.test(url)) return null;
  return { url: url, title: title };
}

function parseLink(src, i) {
  if (src[i] !== "[") return null;
  const close = src.indexOf("]", i + 1);
  if (close < 0 || src[close + 1] !== "(") return null;
  let depth = 1;
  let quote = "";
  let j = close + 2;
  for (; j < src.length; j++) {
    const ch = src[j];
    if (quote) {
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "\n" || ch === "<") return null;
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) break;
    }
  }
  if (depth !== 0 || quote) return null;
  const text = src.slice(i + 1, close);
  const dest = parseDestination(src.slice(close + 2, j));
  if (!dest || text.includes("[")) return null;
  return { text: text, url: dest.url, title: dest.title, end: j + 1 };
}

const LOCAL_IMAGE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|gif|webp|avif)$/i;

function localImageFile(name, dir, pageUrl) {
  if (typeof name !== "string" || !dir || !pageUrl) return null;
  const file = name.trim();
  if (!LOCAL_IMAGE.test(file) || file.includes("..")) return null;
  const base = path.resolve(dir);
  const full = path.resolve(base, file);
  if (full !== path.join(base, file)) return null;
  let stat;
  try {
    stat = fs.statSync(full);
  } catch (err) {
    return null;
  }
  if (!stat.isFile()) return null;
  return cal.safeUrl(pageUrl.replace(/\/$/, "") + "/" + file);
}

function imageSrc(url, ctx) {
  const site = cal.safeUrl(url);
  if (site) return site;
  if (!ctx) return null;
  return localImageFile(url, ctx.dir, ctx.url);
}

function imagePlace(title) {
  const name = String(title || "").trim().toLowerCase();
  if (name === "left" || name === "right" || name === "frame" || name === "behind" || name === "stack") return name;
  return "";
}

function imageFilePath(src, ctx) {
  if (!ctx || !ctx.root || typeof src !== "string" || src.charAt(0) !== "/") return null;
  const rel = src.slice(1);
  if (!rel || rel.split("/").some((part) => part === "" || part === "." || part === "..")) return null;
  const root = path.resolve(ctx.root);
  const full = path.resolve(root, rel);
  if (full !== path.join(root, rel)) return null;
  return full;
}

function readHead(file) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size;
    if (!size) return null;
    const len = Math.min(size, 2 * 1024 * 1024);
    const buf = Buffer.alloc(len);
    const got = fs.readSync(fd, buf, 0, len, 0);
    return got > 0 ? buf.subarray(0, got) : null;
  } catch (err) {
    return null;
  } finally {
    if (fd != null) {
      try { fs.closeSync(fd); } catch (closeErr) { /* the read already failed */ }
    }
  }
}

function boundedSize(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null;
  if (width < 1 || height < 1 || width > 20000 || height > 20000) return null;
  return { width: width, height: height };
}

function pngSize(buf) {
  if (buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  if (buf[4] !== 0x0d || buf[5] !== 0x0a || buf[6] !== 0x1a || buf[7] !== 0x0a) return null;
  if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
  return boundedSize(buf.readUInt32BE(16), buf.readUInt32BE(20));
}

function gifSize(buf) {
  if (buf.length < 10) return null;
  const sig = buf.toString("ascii", 0, 6);
  if (sig !== "GIF87a" && sig !== "GIF89a") return null;
  return boundedSize(buf.readUInt16LE(6), buf.readUInt16LE(8));
}

function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) return null;
    while (i < buf.length && buf[i] === 0xff) i++;
    if (i >= buf.length) return null;
    const marker = buf[i++];
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 1 >= buf.length) return null;
    const len = buf.readUInt16BE(i);
    if (len < 2 || i + len > buf.length) return null;
    const sof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (sof) {
      if (len < 7) return null;
      return boundedSize(buf.readUInt16BE(i + 5), buf.readUInt16BE(i + 3));
    }
    i += len;
  }
  return null;
}

function webpSize(buf) {
  if (buf.length < 30) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return boundedSize(
      1 + buf[24] + (buf[25] << 8) + (buf[26] << 16),
      1 + buf[27] + (buf[28] << 8) + (buf[29] << 16)
    );
  }
  if (chunk === "VP8 ") {
    if (buf.length < 30 || buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return boundedSize(buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff);
  }
  if (chunk === "VP8L") {
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    return boundedSize((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
  }
  return null;
}

function avifSize(buf) {
  if (buf.length < 24 || buf.toString("ascii", 4, 8) !== "ftyp") return null;
  const brand = buf.toString("ascii", 8, 12);
  if (brand !== "avif" && brand !== "avis" && !buf.includes("avif")) return null;
  for (let i = 12; i + 16 <= buf.length; i++) {
    if (buf.toString("ascii", i, i + 4) !== "ispe") continue;
    const size = boundedSize(buf.readUInt32BE(i + 8), buf.readUInt32BE(i + 12));
    if (size) return size;
  }
  return null;
}

function imageDimensions(src, ctx) {
  const file = imageFilePath(src, ctx);
  if (!file) return null;
  const buf = readHead(file);
  if (!buf) return null;
  return pngSize(buf) || gifSize(buf) || webpSize(buf) || jpegSize(buf) || avifSize(buf);
}

const CLOSE_IN_SPIRIT_URL = "/smoke-test/2026/12/22/close-in-spirit/";
const CLOSE_IN_SPIRIT_MAP = "close-in-spirit-map.png";

function closeInSpiritMapHtml(image, ctx) {
  if (!ctx || ctx.url !== CLOSE_IN_SPIRIT_URL) return "";
  const name = path.basename(String(image && image.url || "").trim());
  if (name !== CLOSE_IN_SPIRIT_MAP) return "";
  if (!imageSrc(image.url, ctx)) return "";
  const html = fs.readFileSync(path.join(__dirname, "close-in-spirit-map.html"), "utf8").trim();
  if (!html.startsWith('<figure class="shift"') || /<script|<style|\son[a-z]+\s*=|javascript:/i.test(html)) {
    throw new Error("the Close in Spirit map fragment is not safe to inline");
  }
  return html;
}

function imageTag(image, ctx) {
  const src = imageSrc(image.url, ctx);
  if (!src) return "";
  const place = imagePlace(image.title);
  const cls = place === "left" ? "float-left"
    : place === "right" ? "float-right"
    : place === "behind" ? "behind"
    : place === "frame" ? "frame"
    : place === "stack" ? "stack"
    : "";
  const size = imageSizeAttrs(src, ctx);
  return "<img" + (cls ? ' class="' + cls + '"' : "") + ' src="' + escapeHtml(src) + '" alt="' + escapeHtml(image.text) + '"' + size + ">";
}

function imageSizeAttrs(src, ctx) {
  const dim = imageDimensions(src, ctx);
  if (dim && dim.width < COLUMN_WIDTH_PX && !smallImageNotes.has(src)) {
    smallImageNotes.add(src);
    console.warn("Image " + src + " is " + dim.width + "px wide, narrower than the reading column (about " + COLUMN_WIDTH_PX + "px). It stays at its natural size.");
  }
  return dim ? ' width="' + dim.width + '" height="' + dim.height + '"' : "";
}

function renderInline(src, ctx) {
  let out = "";
  let i = 0;
  while (i < src.length) {
    if (src[i] === "`") {
      const end = src.indexOf("`", i + 1);
      if (end > i) {
        out += "<code>" + escapeHtml(src.slice(i + 1, end)) + "</code>";
        i = end + 1;
        continue;
      }
    }
    if (src.startsWith("![", i)) {
      const image = parseLink(src, i + 1);
      if (image) {
        const tag = imageTag(image, ctx);
        if (tag) out += tag;
        i = image.end;
        continue;
      }
    }
    if (src[i] === "[") {
      const link = parseLink(src, i);
      if (link) {
        const href = safeHref(link.url);
        const inner = renderInline(link.text, ctx);
        out += href ? '<a href="' + escapeHtml(href) + '">' + inner + "</a>" : inner;
        i = link.end;
        continue;
      }
    }
    if (src.startsWith("**", i) || src.startsWith("__", i)) {
      const marker = src.slice(i, i + 2);
      const end = src.indexOf(marker, i + 2);
      if (end > i + 1) {
        out += "<strong>" + renderInline(src.slice(i + 2, end), ctx) + "</strong>";
        i = end + 2;
        continue;
      }
    }
    if ((src[i] === "*" || src[i] === "_") && src[i + 1] !== src[i]) {
      const marker = src[i];
      const end = src.indexOf(marker, i + 1);
      if (end > i && src[end + 1] !== marker) {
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

function renderBlock(block, ctx) {
  const lines = block.split("\n");
  if (lines.every((line) => /^[-*] /.test(line))) {
    return "<ul>\n" + lines.map((line) => "<li>" + renderInline(line.slice(2), ctx) + "</li>").join("\n") + "\n</ul>";
  }
  if (lines.every((line) => /^\d+\. /.test(line))) {
    return "<ol>\n" + lines.map((line) => "<li>" + renderInline(line.replace(/^\d+\. /, ""), ctx) + "</li>").join("\n") + "\n</ol>";
  }
  if (lines.every((line) => /^> ?/.test(line))) {
    const inner = renderMarkdown(lines.map((line) => line.replace(/^> ?/, "")).join("\n"), ctx);
    return "<blockquote>\n" + inner + "\n</blockquote>";
  }
  if (lines.length === 1) {
    if (/^(?:\*\*\*|---)$/.test(lines[0].trim())) return "<hr>";
    const image = lines[0].startsWith("![") ? parseLink(lines[0], 1) : null;
    if (image && lines[0].endsWith(")") && image.end === lines[0].length) {
      const interactive = closeInSpiritMapHtml(image, ctx);
      if (interactive) return interactive;
      const tag = imageTag(image, ctx);
      if (!tag) return "";
      const place = imagePlace(image.title);
      if (place === "frame") return '<figure class="frame">' + tag.replace(' class="frame"', "") + "</figure>";
      if (place) return tag;
      return '<figure class="figure">' + tag + "</figure>";
    }
    const heading = /^(#{1,3}) (.+)$/.exec(lines[0]);
    if (heading) {
      const level = heading[1].length + 1;
      return "<h" + level + ">" + renderInline(heading[2].trim(), ctx) + "</h" + level + ">";
    }
  }
  return "<p>" + renderInline(lines.join(" ").trim(), ctx) + "</p>";
}

function renderMarkdown(src, ctx) {
  const text = String(src || "").replace(/\r\n/g, "\n").trim();
  if (!text) return "";
  return text.split(/\n{2,}/).map((block) => renderBlock(block, ctx)).filter(Boolean).join("\n");
}

function parseScalar(raw) {
  const value = raw.trim();
  if (value === "~" || value === "null" || value === "Null" || value === "NULL") return null;
  if (value === "''" || value === '""') return "";
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    return value.slice(1, -1).replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

function parseYaml(src) {
  const lines = src.split("\n");
  let i = 0;
  function indentOf(line) {
    return /^ */.exec(line)[0].length;
  }
  function parseMap(minIndent) {
    const obj = {};
    while (i < lines.length) {
      const line = lines[i];
      if (line.trim() === "" || /^\s*#/.test(line)) {
        i++;
        continue;
      }
      const indent = indentOf(line);
      if (indent < minIndent) break;
      const mapped = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line.slice(indent));
      if (!mapped) throw new Error("could not read front matter line: " + line.trim());
      const key = mapped[1];
      const rest = mapped[2];
      i++;
      if (rest === "|" || rest === "|-" || rest === "|+" || rest === ">" || rest === ">-" || rest === ">+") {
        const block = [];
        let blockIndent = null;
        while (i < lines.length) {
          const next = lines[i];
          if (next.trim() === "") {
            block.push("");
            i++;
            continue;
          }
          const nextIndent = indentOf(next);
          if (blockIndent === null) blockIndent = nextIndent;
          if (nextIndent < blockIndent) break;
          block.push(next.slice(blockIndent));
          i++;
        }
        obj[key] = block.join("\n").replace(/\s+$/, "");
      } else if (rest === "") {
        let j = i;
        while (j < lines.length && lines[j].trim() === "") j++;
        if (j < lines.length && indentOf(lines[j]) > indent) {
          i = j;
          obj[key] = parseMap(indentOf(lines[j]));
        } else obj[key] = "";
      } else obj[key] = parseScalar(rest);
    }
    return obj;
  }
  return parseMap(0);
}

function splitFrontMatter(text) {
  const src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = src.split("\n");
  if (lines[0].trim() !== "---") throw new Error("missing front matter");
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("front matter is not closed");
  return { data: parseYaml(lines.slice(1, end).join("\n")), body: lines.slice(end + 1).join("\n") };
}

function readNote(data, where) {
  const note = data.agent_note;
  if (note == null || note === "") return null;
  if (typeof note !== "object") throw new Error(where + " has an agent note that is not a block");
  const body = typeof note.body === "string" ? note.body.trim() : "";
  const credit = typeof note.credit === "string" ? note.credit.trim() : "";
  if (!body && !credit) return null;
  if (!credit) throw new Error(where + " has an agent note with no credit line");
  if (!body) throw new Error(where + " has a credit line but the agent note is empty");
  return { body: body, credit: credit };
}

function renderNote(note, ctx) {
  return '<aside class="credit" data-voice="agent">\n<p class="credit-who">Agent note</p>\n'
    + renderMarkdown(note.body, ctx) + '\n<p class="credit-line">' + escapeHtml(note.credit) + "</p>\n</aside>";
}

function shareImageIsPlaced(bodyHtml, image) {
  if (!image) return false;
  const src = escapeHtml(image);
  return bodyHtml.includes('class="float-right" src="' + src + '"')
    || bodyHtml.includes('class="float-left" src="' + src + '"')
    || bodyHtml.includes('class="behind" src="' + src + '"')
    || bodyHtml.includes('class="stack" src="' + src + '"')
    || bodyHtml.includes('<figure class="frame"><img src="' + src + '"')
    || (src.endsWith("/" + CLOSE_IN_SPIRIT_MAP) && bodyHtml.includes('<figure class="shift" id="shift"'));
}

function renderPostPage(post, bodyHtml, noteHtml, ctx) {
  const figure = post.image && !shareImageIsPlaced(bodyHtml, post.image)
    ? '<figure class="figure"><img src="' + escapeHtml(post.image) + '" alt="' + escapeHtml(post.title) + '"' + imageSizeAttrs(post.image, ctx) + "></figure>\n"
    : "";
  const proseClass = bodyHtml.includes('<img class="behind"') ? "prose voice-author has-behind" : "prose voice-author";
  const note = noteHtml ? "\n" + noteHtml : "";
  // agent_note always prints an "Agent note" heading and needs body text, so this
  // credit is a quiet byline after the prose.
  const byline = post.url === CLOSE_IN_SPIRIT_URL
    ? '\n<p class="byline">Written by Hitch, an AI agent.</p>'
    : "";
  const ogImage = post.image ? "https://aj-ferguson.com" + post.image : "https://aj-ferguson.com/assets/og/name-card.png";
  const ogAlt = post.image ? post.title : "AJ Ferguson";
  const pageUrl = "https://aj-ferguson.com" + post.url;
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + "<title>" + escapeHtml(post.title) + " — AJ Ferguson</title>\n"
    + '<meta name="description" content="' + escapeHtml(publicDescription(post)) + '">\n'
    + '<meta name="referrer" content="same-origin">\n'
    + '<meta http-equiv="Content-Security-Policy" content="' + PUBLIC_CSP + '">\n'
    + ICONS
    + PRELOAD_400
    + '<link rel="stylesheet" href="/assets/site.css">\n'
    + '<link rel="alternate" type="application/atom+xml" title="AJ Ferguson — SmokeTest" href="/feed.xml">\n'
    + '<meta property="og:title" content="' + escapeHtml(post.title) + '">\n'
    + '<meta property="og:description" content="' + escapeHtml(publicDescription(post)) + '">\n'
    + '<meta property="og:type" content="article">\n'
    + '<meta property="og:url" content="' + escapeHtml(pageUrl) + '">\n'
    + '<meta property="og:image" content="' + escapeHtml(ogImage) + '">\n'
    + '<meta property="og:image:alt" content="' + escapeHtml(ogAlt) + '">\n'
    + "</head>\n<body class=\"page\">\n"
    + '<a class="skip" href="#content">Skip to content</a>\n'
    + '<button class="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-nav"><span></span><span></span><span></span></button>\n'
    + '<nav id="site-nav" inert aria-hidden="true"><ul>\n'
    + '<li><a href="/smoke-test/" aria-current="true">SmokeTest</a></li>\n'
    + "</ul></nav>\n"
    + '<main id="content" class="post column">\n'
    + '<p class="mark"><a href="/">AJ Ferguson</a></p>\n'
    + '<p class="kicker"><a href="/smoke-test/">SmokeTest</a></p>\n'
    + '<p class="date"><time datetime="' + escapeHtml(post.date) + '">' + escapeHtml(formatDate(post.date)) + "</time></p>\n"
    + "<h1>" + escapeHtml(post.title) + "</h1>\n"
    + '<div class="' + proseClass + '" data-voice="author">\n' + figure + bodyHtml + "</div>" + byline + note + "\n"
    + '<p class="end"><a href="/smoke-test/">Back to SmokeTest</a><a href="/feed.xml">Feed</a></p>\n'
    + "</main>\n"
    + COLOPHON
    + '<script src="/assets/menu.js"></script>\n'
    + COUNT_SCRIPTS
    + "</body>\n</html>\n";
}

function renderIndex(posts) {
  const newest = cal.parseISODate(posts[0].date);
  const label = MONTHS[newest.m - 1] + " " + newest.y;
  const seen = new Set();
  const articles = posts.map((post) => {
    const id = seen.has(post.date) ? "" : " id=\"day-" + post.date + "\"";
    seen.add(post.date);
    const subtitle = typeof post.subtitle === "string" ? post.subtitle.trim() : "";
    const sub = subtitle ? '<p class="sub">' + escapeHtml(subtitle) + "</p>\n" : "";
    return '<article class="entry"' + id + ">\n"
      + '<h2><a href="' + escapeHtml(post.url) + '">' + escapeHtml(post.title) + "</a></h2>\n"
      + sub
      + '<time datetime="' + escapeHtml(post.date) + '">' + escapeHtml(formatDate(post.date)) + "</time>\n"
      + "</article>";
  }).join("\n");
  const mini = cal.renderMini({ version: 1, posts: posts }, newest.y, newest.m);
  return '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + "<title>SmokeTest — AJ Ferguson</title>\n"
    + '<meta name="description" content="Notes from AJ Ferguson.">\n'
    + '<meta name="referrer" content="same-origin">\n'
    + '<meta http-equiv="Content-Security-Policy" content="' + PUBLIC_CSP + '">\n'
    + ICONS
    + PRELOAD_400
    + '<link rel="stylesheet" href="/assets/site.css">\n'
    + '<link rel="alternate" type="application/atom+xml" title="AJ Ferguson — SmokeTest" href="/feed.xml">\n'
    + '<meta property="og:title" content="SmokeTest — AJ Ferguson">\n'
    + '<meta property="og:description" content="Notes from AJ Ferguson.">\n'
    + '<meta property="og:type" content="website">\n'
    + '<meta property="og:url" content="https://aj-ferguson.com/smoke-test/">\n'
    + '<meta property="og:image" content="https://aj-ferguson.com/assets/og/name-card.png">\n'
    + '<meta property="og:image:alt" content="AJ Ferguson">\n'
    + '<!-- site-map: section="SmokeTest" title="SmokeTest" summary="Short notes, newest first." order="1" -->\n'
    + "</head>\n<body class=\"page\">\n"
    + '<a class="skip" href="#content">Skip to content</a>\n'
    + '<button class="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="site-nav"><span></span><span></span><span></span></button>\n'
    + '<nav id="site-nav" inert aria-hidden="true"><ul>\n'
    + '<li><a href="/smoke-test/" aria-current="true">SmokeTest</a></li>\n'
    + "</ul></nav>\n"
    + '<main id="content">\n'
    + '<header class="now-head">\n<div class="column">\n'
    + '<p class="mark"><a href="/">AJ Ferguson</a></p>\n'
    + "<h1>SmokeTest</h1>\n"
    + "<!-- [AJ's line, optional] -->\n"
    + "</div>\n<div class=\"mini\">\n"
    + '<button type="button" class="open-month" id="open-month" data-year="' + newest.y + '" data-month="' + newest.m
    + '" aria-haspopup="dialog" aria-controls="month" aria-label="Open ' + label + ' calendar">' + label + "</button>\n"
    + mini + "\n"
    + "<noscript><p class=\"quiet\">Opening the month needs JavaScript. Days with notes are linked above.</p></noscript>\n"
    + "</div>\n</header>\n"
    + '<div class="entries column">\n' + articles + "\n</div>\n"
    + '<p class="feed column"><a href="/feed.xml">Feed</a></p>\n'
    + "</main>\n"
    + COLOPHON
    + '<dialog id="month" class="month" aria-labelledby="month-title"></dialog>\n'
    + '<script src="/assets/menu.js"></script>\n'
    + '<script src="/assets/calendar.js"></script>\n'
    + COUNT_SCRIPTS
    + "</body>\n</html>\n";
}

function renderFeed(posts) {
  const entries = posts.map((post) => {
    const abs = "https://aj-ferguson.com" + post.url;
    return "  <entry>\n"
      + "    <title>" + escapeHtml(post.title) + "</title>\n"
      + '    <link href="' + escapeHtml(abs) + '"/>\n'
      + "    <id>" + escapeHtml(abs) + "</id>\n"
      + "    <updated>" + post.date + "T00:00:00Z</updated>\n"
      + "    <summary>" + escapeHtml(publicDescription(post)) + "</summary>\n"
      + "  </entry>";
  }).join("\n");
  return '<?xml version="1.0" encoding="utf-8"?>\n'
    + '<feed xmlns="http://www.w3.org/2005/Atom">\n'
    + "  <title>AJ Ferguson — SmokeTest</title>\n"
    + '  <link href="https://aj-ferguson.com/feed.xml" rel="self"/>\n'
    + '  <link href="https://aj-ferguson.com/smoke-test/"/>\n'
    + "  <updated>" + posts[0].date + "T00:00:00Z</updated>\n"
    + "  <id>https://aj-ferguson.com/smoke-test/</id>\n"
    + "  <author><name>AJ Ferguson</name></author>\n"
    + entries + "\n"
    + "</feed>\n";
}

function normalizeOne(post) {
  const list = cal.normalizePosts({ version: 1, posts: [post] });
  if (!list || list.length !== 1) return null;
  return list[0];
}

function htmlPathForUrl(url) {
  if (!/^\/smoke-test\/\d{4}\/\d{2}\/\d{2}\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(url)) {
    throw new Error("hand-written url is not a SmokeTest post: " + url);
  }
  return "smoke-test" + url.slice(11) + "index.html";
}

function walk(dir, prefix, found) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
    if (name.name === "_manual.json") continue;
    const rel = prefix ? prefix + "/" + name.name : name.name;
    const full = path.join(dir, name.name);
    if (name.isDirectory()) walk(full, rel, found);
    else if (name.isFile()) found.push(rel);
  }
}

function loadManual(root) {
  const file = path.join(root, "smoke-test/_manual.json");
  if (!fs.existsSync(file)) return [];
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error("smoke-test/_manual.json is not valid JSON");
  }
  if (!data || !Array.isArray(data.posts)) throw new Error("smoke-test/_manual.json needs a posts array");
  return data.posts.map((post) => {
    const clean = normalizeOne(post);
    if (!clean) throw new Error("a hand-written post is missing a date, title, or site path");
    if (clean.url !== post.url || clean.date !== post.date || clean.title !== post.title) {
      throw new Error("a hand-written post was not kept as written: " + (post && post.title));
    }
    const rel = htmlPathForUrl(clean.url);
    if (!fs.existsSync(path.join(root, rel))) throw new Error("missing hand-written page " + rel);
    return { record: clean, html: rel };
  });
}

function loadGenerated(root, manualUrls) {
  const found = [];
  walk(path.join(root, "smoke-test"), "", found);
  const posts = [];
  for (const rel of found) {
    if (!rel.endsWith("/index.md")) continue;
    const match = MD_RE.exec(rel);
    if (!match) throw new Error("not a dated post: smoke-test/" + rel);
    const pathDate = match[1] + "-" + match[2] + "-" + match[3];
    const slug = match[4];
    const url = "/smoke-test/" + match[1] + "/" + match[2] + "/" + match[3] + "/" + slug + "/";
    if (manualUrls.has(url)) throw new Error(url + " is hand-written; remove its index.md");
    const postDir = path.join(root, "smoke-test", path.dirname(rel));
    const ctx = { dir: postDir, url: url, root: root };
    const split = splitFrontMatter(fs.readFileSync(path.join(root, "smoke-test", rel), "utf8"));
    const data = split.data;
    if (typeof data.title !== "string" || !data.title.trim()) throw new Error(url + " needs a title");
    if (data.subtitle != null && typeof data.subtitle !== "string") throw new Error(url + " has a subtitle that is not text");
    const date = typeof data.date === "string" ? data.date.trim() : "";
    if (date !== pathDate) throw new Error("folder date " + pathDate + " does not match the date field " + (date || "(empty)") + " for " + url);
    let image = null;
    if (data.image != null && data.image !== "") {
      const raw = typeof data.image === "string" ? data.image.trim() : "";
      image = cal.safeUrl(raw) || localImageFile(raw, postDir, url);
      if (!image) throw new Error(url + " has a share image that is not a site path");
    }
    const record = normalizeOne({
      date: pathDate,
      title: data.title.trim(),
      subtitle: (data.subtitle || "").trim(),
      url: url,
      image: image,
      media: [],
      offers: []
    });
    if (!record) throw new Error(url + " did not pass the post checks");
    const note = readNote(data, url);
    posts.push({
      record: record,
      html: "smoke-test" + url.slice(11) + "index.html",
      page: renderPostPage(record, renderMarkdown(split.body, ctx), note ? renderNote(note, ctx) : "", ctx)
    });
  }
  return { posts: posts, files: found };
}

function renderSitemap(posts) {
  const newest = posts[0].date;
  const entries = [{ loc: "https://aj-ferguson.com/", lastmod: newest }, { loc: "https://aj-ferguson.com/smoke-test/", lastmod: newest }]
    .concat(posts.map((post) => ({ loc: "https://aj-ferguson.com" + post.url, lastmod: post.date })));
  return '<?xml version="1.0" encoding="utf-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + entries.map((entry) => "  <url><loc>" + escapeHtml(entry.loc) + "</loc><lastmod>" + entry.lastmod + "</lastmod></url>").join("\n")
    + "\n</urlset>\n";
}

function buildNow(options) {
  const root = path.resolve((options && options.root) || path.join(__dirname, ".."));
  const check = Boolean(options && options.check);
  smallImageNotes.clear();
  const manual = loadManual(root);
  const manualUrls = new Set(manual.map((post) => post.record.url));
  const generated = loadGenerated(root, manualUrls);
  const posts = manual.map((post) => post.record).concat(generated.posts.map((post) => post.record));
  if (!posts.length) throw new Error("there are no posts");
  posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  const files = new Map();
  files.set("posts.json", JSON.stringify({ version: 1, posts: posts }, null, 2) + "\n");
  files.set("smoke-test/index.html", renderIndex(posts));
  files.set("feed.xml", renderFeed(posts));
  // sitemap.xml is written by scripts/build-map.js, which lists every page.
  for (const post of generated.posts) files.set(post.html, post.page);

  const protectedHtml = new Set(manual.map((post) => post.html));
  const removed = [];
  for (const rel of generated.files) {
    if (!HTML_RE.test(rel)) continue;
    const fullRel = "smoke-test/" + rel;
    if (protectedHtml.has(fullRel) || files.has(fullRel)) continue;
    removed.push(fullRel);
  }

  const written = [];
  const diffs = [];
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
  for (const rel of removed) {
    diffs.push(rel);
    if (!check) {
      fs.unlinkSync(path.join(root, rel));
    }
  }
  if (check && diffs.length) throw new Error("generated files differ:\n" + diffs.join("\n"));
  // The publications page, site map, llms.txt, sitemap.xml, and footer links
  // are rebuilt from the pages themselves (scripts/build-map.js).
  // The republished old blog posts, /archive/, and old-address redirects (scripts/build-archive.js).
  const archive = require("./build-archive.js").buildArchive({ root: root, check: check });
  const map = require("./build-map.js").buildMap({ root: root, check: check });
  return { written: written.concat(archive.written, map.written), removed: check ? [] : removed };
}

function main() {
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
    const result = buildNow({ root: root, check: check });
    if (check) console.log("SmokeTest pages match.");
    else if (result.written.length) console.log(result.written.join("\n"));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { buildNow: buildNow, renderMarkdown: renderMarkdown };

if (require.main === module) main();
