/*
 * Now calendar. Posts are data, never markup.
 * URLs must be same-site paths. Unknown media is ignored.
 * The dialog is a native <dialog>; this file only fills it and turns the month.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { api.init(); });
    } else api.init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
  var MEDIA = { image: 1, audio: 1, video: 1 };
  var SOURCES = { "/posts.json": 1, "/samples/posts.json": 1 };

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function iso(p) { return p.y + "-" + pad(p.m) + "-" + pad(p.d); }

  function parseISODate(value) {
    if (typeof value !== "string") return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1) return null;
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return { y: y, m: mo, d: d };
  }

  function addMonths(y, m, delta) {
    var dt = new Date(y, m - 1 + delta, 1);
    return { y: dt.getFullYear(), m: dt.getMonth() + 1 };
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function safeUrl(url) {
    if (typeof url !== "string") return null;
    if (url.length < 1 || url.length > 300) return null;
    if (url.charAt(0) !== "/") return null;
    if (url.charAt(1) === "/" || url.charAt(1) === "\\") return null;
    if (/[\u0000-\u001f\u007f\s\\<>"'`]/.test(url)) return null;
    var decoded;
    try { decoded = decodeURIComponent(url); } catch (e) { return null; }
    if (!decoded || decoded.charAt(0) !== "/") return null;
    if (decoded.charAt(1) === "/" || decoded.charAt(1) === "\\") return null;
    if (/[\u0000-\u001f\u007f\s\\<>"'`]/.test(decoded)) return null;
    if (decoded.indexOf("..") !== -1) return null;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) return null;
    return url;
  }

  function normalizeMedia(item) {
    if (!item || typeof item !== "object") return null;
    if (!MEDIA[item.type]) return null;
    var src = safeUrl(item.src);
    if (!src) return null;
    var alt = "";
    if (item.alt != null) {
      if (typeof item.alt !== "string" || item.alt.length > 300) return null;
      alt = item.alt;
    }
    var out = { type: item.type, src: src };
    if (item.type === "image") out.alt = alt;
    if (item.type === "video" && item.poster != null) {
      var poster = safeUrl(item.poster);
      if (!poster) return null;
      out.poster = poster;
    }
    return out;
  }

  function normalizeOffer(item) {
    if (!item || typeof item !== "object") return null;
    if (typeof item.title !== "string") return null;
    var title = item.title.trim();
    if (!title || title.length > 120) return null;
    var url = safeUrl(item.url);
    if (!url) return null;
    return { title: title, url: url };
  }

  function normalizePost(post) {
    if (!post || typeof post !== "object") return null;
    var parsed = parseISODate(post.date);
    if (!parsed) return null;
    if (typeof post.title !== "string" || !post.title.trim() || post.title.length > 200) return null;
    if (typeof post.subtitle !== "string" || post.subtitle.length > 280) return null;
    var url = safeUrl(post.url);
    if (!url) return null;
    var image = null;
    if (post.image != null) {
      image = safeUrl(post.image);
      if (!image) return null;
    }
    var media = [];
    if (post.media != null) {
      if (!Array.isArray(post.media) || post.media.length > 12) return null;
      for (var i = 0; i < post.media.length; i++) {
        var item = normalizeMedia(post.media[i]);
        if (!item) return null;
        media.push(item);
      }
    }
    var offers = [];
    if (post.offers != null) {
      if (!Array.isArray(post.offers) || post.offers.length > 12) return null;
      for (var j = 0; j < post.offers.length; j++) {
        var offer = normalizeOffer(post.offers[j]);
        if (!offer) return null;
        offers.push(offer);
      }
    }
    return {
      date: iso(parsed),
      title: post.title,
      subtitle: post.subtitle,
      url: url,
      image: image,
      media: media,
      offers: offers
    };
  }

  function normalizePosts(input) {
    var list;
    if (Array.isArray(input)) list = input;
    else if (input && typeof input === "object" && input.version === 1 && Array.isArray(input.posts)) list = input.posts;
    else return null;
    return list.map(normalizePost).filter(Boolean);
  }

  function buildMonth(posts, year, month) {
    var byDate = new Map();
    (posts || []).forEach(function (post) {
      var parsed = parseISODate(post && post.date);
      if (!parsed) return;
      var key = iso(parsed);
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push(post);
    });
    var firstWd = new Date(year, month - 1, 1).getDay();
    var dim = new Date(year, month, 0).getDate();
    var total = Math.ceil((firstWd + dim) / 7) * 7;
    var start = new Date(year, month - 1, 1 - firstWd);
    var weeks = [];
    for (var i = 0; i < total; i++) {
      var dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var y = dt.getFullYear();
      var m = dt.getMonth() + 1;
      var d = dt.getDate();
      var date = iso({ y: y, m: m, d: d });
      var inMonth = y === year && m === month;
      if (i % 7 === 0) weeks.push([]);
      weeks[weeks.length - 1].push({
        date: date,
        y: y,
        m: m,
        d: d,
        inMonth: inMonth,
        posts: inMonth ? (byDate.get(date) || []) : []
      });
    }
    return { label: MONTHS[month - 1] + " " + year, year: year, month: month, weeks: weeks };
  }

  function countLabel(monthName, day, count) {
    return monthName + " " + day + ", " + count + (count === 1 ? " post" : " posts");
  }

  function renderTable(posts, year, month, fragmentPrefix) {
    var model = buildMonth(posts, year, month);
    var head = DOW.map(function (name, i) {
      return '<th scope="col"><abbr title="' + name + '">' + LETTERS[i] + "</abbr></th>";
    }).join("");
    var body = model.weeks.map(function (week) {
      return "<tr>" + week.map(function (day) {
        if (!day.inMonth) return '<td class="out">' + day.d + "</td>";
        if (!day.posts.length) return "<td>" + day.d + "</td>";
        var label = countLabel(MONTHS[day.m - 1], day.d, day.posts.length);
        var href = day.posts.length === 1 ? day.posts[0].url : "#" + fragmentPrefix + day.date;
        return '<td><a href="' + escapeHtml(href) + '" aria-label="' + escapeHtml(label) + '">' + day.d + '<span class="dot" aria-hidden="true"></span></a></td>';
      }).join("") + "</tr>";
    }).join("");
    return '<table class="cal"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>";
  }

  function renderMini(input, year, month) {
    var clean = normalizePosts(input);
    if (!clean) return "";
    return renderTable(clean, year, month, "day-");
  }

  function renderMonth(input, year, month) {
    var clean = normalizePosts(input);
    if (!clean) return "";
    var label = MONTHS[month - 1] + " " + year;
    var items = clean.filter(function (p) {
      var d = parseISODate(p.date);
      return d && d.y === year && d.m === month;
    }).slice().sort(function (a, b) {
      if (a.date < b.date) return -1;
      if (a.date > b.date) return 1;
      return 0;
    });
    var groups = [];
    items.forEach(function (p) {
      if (!groups.length || groups[groups.length - 1].date !== p.date) groups.push({ date: p.date, posts: [p] });
      else groups[groups.length - 1].posts.push(p);
    });
    var list;
    if (!groups.length) list = '<p class="quiet">No notes this month.</p>';
    else {
      list = groups.map(function (g) {
        var d = parseISODate(g.date);
        var lis = g.posts.map(function (p) {
          var sub = p.subtitle ? "<p>" + escapeHtml(p.subtitle) + "</p>" : "";
          return '<li><a href="' + escapeHtml(p.url) + '">' + escapeHtml(p.title) + "</a>" + sub + "</li>";
        }).join("");
        return '<section class="day-group" id="month-day-' + g.date + '"><h3><time datetime="' + g.date + '">' + d.d + " " + MONTHS[d.m - 1] + "</time></h3><ul>" + lis + "</ul></section>";
      }).join("");
    }
    return '<div class="month-frame">'
      + '<button type="button" class="close">Close</button>'
      + '<div class="month-nav">'
      + '<button type="button" class="prev" aria-label="Previous month"><span aria-hidden="true">\u2190</span></button>'
      + '<h2 id="month-title">' + escapeHtml(label) + "</h2>"
      + '<button type="button" class="next" aria-label="Next month"><span aria-hidden="true">\u2192</span></button>'
      + "</div>"
      + '<div class="grid-scroll">' + renderTable(clean, year, month, "month-day-") + "</div>"
      + '<div class="month-list" aria-label="Posts in ' + escapeHtml(label) + '">' + list + "</div>"
      + "</div>";
  }

  function renderMedia(item) {
    var clean = normalizeMedia(item);
    if (!clean) return "";
    var src = escapeHtml(clean.src);
    if (clean.type === "image") return '<img src="' + src + '" alt="' + escapeHtml(clean.alt || "") + '">';
    if (clean.type === "audio") return '<audio controls src="' + src + '"></audio>';
    if (clean.type === "video") {
      var poster = clean.poster ? ' poster="' + escapeHtml(clean.poster) + '"' : "";
      return '<video controls playsinline src="' + src + '"' + poster + "></video>";
    }
    return "";
  }

  function renderOffer(item) {
    var clean = normalizeOffer(item);
    if (!clean) return "";
    return '<a href="' + escapeHtml(clean.url) + '">' + escapeHtml(clean.title) + "</a>";
  }

  function renderError() {
    return '<div class="month-frame"><button type="button" class="close">Close</button><p class="quiet">The calendar could not be loaded.</p></div>';
  }

  function lockScroll() {
    var y = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add("modal-open");
    document.body.dataset.scrollY = String(y);
    document.body.style.position = "fixed";
    document.body.style.top = "-" + y + "px";
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
  }

  function unlockScroll() {
    var y = parseInt(document.body.dataset.scrollY || "0", 10) || 0;
    document.documentElement.classList.remove("modal-open");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    delete document.body.dataset.scrollY;
    window.scrollTo(0, y);
  }

  function init(doc) {
    doc = doc || document;
    var dialog = doc.getElementById("month");
    var opener = doc.getElementById("open-month");
    if (!dialog || !opener || typeof dialog.showModal !== "function") return;
    if (opener.getAttribute("data-ready") === "1") return;
    opener.setAttribute("data-ready", "1");

    var source = opener.getAttribute("data-posts") || "/posts.json";
    if (!SOURCES[source]) source = "/posts.json";
    var year = parseInt(opener.getAttribute("data-year"), 10);
    var month = parseInt(opener.getAttribute("data-month"), 10);
    if (!year || month < 1 || month > 12) {
      var now = new Date();
      year = now.getFullYear();
      month = now.getMonth() + 1;
    }
    var view = { y: year, m: month };
    var posts = null;
    var failed = false;

    function paint(focusSel) {
      dialog.innerHTML = failed || !posts ? renderError() : renderMonth(posts, view.y, view.m);
      if (focusSel) {
        var el = dialog.querySelector(focusSel);
        if (el) el.focus();
      }
    }

    function load() {
      if (posts || failed) return Promise.resolve();
      return fetch(source, {
        credentials: "same-origin",
        mode: "same-origin",
        redirect: "error",
        headers: { "Accept": "application/json" }
      }).then(function (res) {
        if (!res.ok) throw new Error("status");
        var type = res.headers.get("content-type") || "";
        if (type && type.indexOf("json") === -1) throw new Error("type");
        return res.json();
      }).then(function (data) {
        var parsed = normalizePosts(data);
        if (parsed === null) throw new Error("shape");
        posts = parsed;
      }).catch(function () {
        failed = true;
        posts = null;
      });
    }

    dialog.addEventListener("close", unlockScroll);
    dialog.addEventListener("click", function (e) {
      var t = e.target;
      if (t === dialog || (t.closest && t.closest(".close"))) {
        dialog.close();
        return;
      }
      var prev = t.closest && t.closest(".prev");
      var next = t.closest && t.closest(".next");
      if (!prev && !next) return;
      var shifted = addMonths(view.y, view.m, prev ? -1 : 1);
      view = { y: shifted.y, m: shifted.m };
      paint(prev ? ".prev" : ".next");
    });

    opener.addEventListener("click", function () {
      load().then(function () {
        paint();
        if (!dialog.open) {
          lockScroll();
          try { dialog.showModal(); }
          catch (err) { unlockScroll(); }
        }
      });
    });
  }

  return {
    parseISODate: parseISODate,
    addMonths: addMonths,
    escapeHtml: escapeHtml,
    safeUrl: safeUrl,
    normalizePosts: normalizePosts,
    buildMonth: buildMonth,
    renderMini: renderMini,
    renderMonth: renderMonth,
    renderMedia: renderMedia,
    renderOffer: renderOffer,
    init: init
  };
});
