/*
 * Extra visit events for GoatCounter.
 *
 * The page loads GoatCounter's count.js from https://gc.zgo.at/count.js,
 * with data-goatcounter="https://aj-ferguson.goatcounter.com/count".
 * That script sends the pageview, forwards the query string, and honors
 * https://aj-ferguson.com/#toggle-goatcounter. This file only adds events.
 * It also honors the one-way link https://aj-ferguson.com/?notme=1, which
 * sets skipgc and never clears it (see applyNotMe).
 * Load it first so window.goatcounter is set before count.js runs.
 *
 *   provider   "goatcounter"
 *   siteId     aj-ferguson
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof document === "undefined" || !root.location) return;
  var nav = root.navigator || {};
  var notme = api.applyNotMe(root);
  var signals = api.signalsFrom({
    doNotTrack: nav.doNotTrack || root.doNotTrack || nav.msDoNotTrack,
    globalPrivacyControl: nav.globalPrivacyControl
  }, root.location, notme.storage);
  root.goatcounter = api.countSettings(api.config, signals, {
    path: root.location.pathname || "/",
    hostname: root.location.hostname,
    missing: !!(document.body && document.body.classList.contains("missing"))
  });
  var boot = function () { api.watch(root); api.showNotMeNote(root, notme); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var ANALYTICS_CONFIG = {
    provider: "goatcounter",
    siteId: "aj-ferguson"
  };

  var PUBLIC_CSP = "default-src 'self'; base-uri 'self'; form-action 'none'; object-src 'none'; script-src 'self' https://gc.zgo.at; style-src 'self'; font-src 'self'; img-src 'self' https://aj-ferguson.goatcounter.com https://gc.zgo.at; media-src 'self'; connect-src 'self' https://aj-ferguson.goatcounter.com https://gc.zgo.at https://log.aj-ferguson.com; upgrade-insecure-requests";
  var CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign", "ref"];
  var SCROLLS = { 25: 1, 50: 1, 75: 1, 100: 1 };
  var BUCKETS = [30, 60, 120, 300];
  var BUCKET_OK = { 30: 1, 60: 1, 120: 1, 300: 1 };

  function cleanTag(value) {
    if (typeof value !== "string") return "";
    var trimmed = value.trim();
    return /^[A-Za-z0-9._~-]{1,80}$/.test(trimmed) ? trimmed : "";
  }

  function cleanPath(value) {
    if (typeof value !== "string") return "/";
    var path = value.split("#")[0].split("?")[0];
    if (path.charAt(0) !== "/" || path.charAt(1) === "/") return "/";
    if (path.length > 300) path = path.slice(0, 300);
    return path;
  }

  function cleanHost(value) {
    if (typeof value !== "string") return "";
    var host = value.toLowerCase().replace(/:\d+$/, "").replace(/\.+$/, "");
    if (!/^[a-z0-9.-]{1,253}$/.test(host) || host.indexOf("..") !== -1) return "";
    return host;
  }

  function isAdmin(path) {
    return path === "/admin" || path.indexOf("/admin/") === 0;
  }

  function isLocalHost(hostname) {
    if (!hostname) return false;
    var host = String(hostname).toLowerCase().replace(/\.+$/, "");
    if (host === "localhost" || host === "::1" || host === "[::1]" || host === "0.0.0.0") return true;
    if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
    return false;
  }

  function siteCode(provider, siteId) {
    var id = String(siteId || "").trim().toLowerCase();
    if (provider === "goatcounter") {
      return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(id) ? id : "";
    }
    return "";
  }

  function trackingBlocked(signals) {
    if (!signals) return false;
    if (signals.doNotTrack === "1" || signals.doNotTrack === "yes") return true;
    if (signals.globalPrivacyControl === true || signals.globalPrivacyControl === "1") return true;
    if (signals.optOut) return true;
    return false;
  }

  function signalsFrom(nav, location, storage) {
    nav = nav || {};
    location = location || {};
    var dnt = nav.doNotTrack || nav.msDoNotTrack;
    if ((dnt == null || dnt === "") && nav.windowDoNotTrack != null) dnt = nav.windowDoNotTrack;
    var optOut = /(?:^|[?&])analytics=0(?:&|$)/.test(location.search || "");
    if (storage) {
      try {
        if (storage.getItem("skipgc") === "t") optOut = true;
      } catch (err) { /* leave the visit to count.js */ }
    }
    return {
      doNotTrack: dnt == null || dnt === "" ? null : String(dnt),
      globalPrivacyControl: nav.globalPrivacyControl === true || nav.globalPrivacyControl === "1",
      optOut: optOut
    };
  }

  function collecting(config, signals, page) {
    page = page || {};
    if (!config || config.provider == null || config.provider === "" || !config.siteId) return false;
    if (trackingBlocked(signals)) return false;
    if (isAdmin(page.path || "")) return false;
    if (isLocalHost(page.hostname || "")) return false;
    return !!siteCode(config.provider, config.siteId);
  }

  function countSettings(config, signals, page) {
    var off = { no_onload: true, no_events: true };
    if (!collecting(config, signals, page) || !config || config.provider !== "goatcounter") return off;
    var settings = { endpoint: "https://" + siteCode("goatcounter", config.siteId) + ".goatcounter.com/count" };
    if (page && page.missing) {
      var encoded = "404:" + cleanPath(page.path);
      settings.event = true;
      settings.path = encoded;
      settings.title = encoded;
    }
    return settings;
  }

  function eventPath(name, props) {
    props = props || {};
    var path = cleanPath(props.path || "/");
    if (name === "scroll" && SCROLLS[props.depth]) return "scroll-" + props.depth + ":" + path;
    if (name === "read") return "read:" + path;
    if (name === "engaged" && BUCKET_OK[props.seconds]) return "engaged-" + props.seconds + ":" + path;
    if (name === "outbound" || name === "out") {
      var host = cleanHost(props.host);
      return host ? "out:" + host : "";
    }
    if (name === "rss" || name === "feed") return "rss:" + path;
    if (name === "nav") {
      var to = cleanPath(props.to);
      return props.to ? "nav:" + to : "";
    }
    if (name === "404" || name === "not_found") return "404:" + path;
    if (name === "hop") return hopPath(props.referrer, props.page);
    return "";
  }

  function hopPath(referrer, pageUrl) {
    var current;
    try { current = new URL(pageUrl); }
    catch (err) { return ""; }
    var to = cleanPath(current.pathname || "/");
    var from = "(entry)";
    if (referrer) {
      try {
        var ref = new URL(referrer);
        if (ref.origin === current.origin) from = cleanPath(ref.pathname || "/");
      } catch (err) { /* an unreadable referrer is an entry */ }
    }
    return "hop:" + from + ">" + to;
  }

  function goatcounterVars(event) {
    if (!event || event.name === "pageview") return null;
    var path = eventPath(event.name, event.props || {});
    if (!path) return null;
    return { event: true, path: path, title: path };
  }

  function campaignFromSearch(search) {
    var raw = typeof search === "string" ? search : "";
    if (raw.charAt(0) === "?") raw = raw.slice(1);
    var params;
    try { params = new URLSearchParams(raw); }
    catch (err) { return {}; }
    var out = {};
    for (var i = 0; i < CAMPAIGN_KEYS.length; i++) {
      var key = CAMPAIGN_KEYS[i];
      var clean = cleanTag(params.get(key) || "");
      if (clean) out[key] = clean;
    }
    return out;
  }

  function campaignQuery(props) {
    var parts = [];
    for (var i = 0; i < CAMPAIGN_KEYS.length; i++) {
      var key = CAMPAIGN_KEYS[i];
      if (!props[key]) continue;
      parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(props[key]));
    }
    return parts.length ? "?" + parts.join("&") : "";
  }

  function classifyClick(href, pageUrl) {
    var current;
    var dest;
    try {
      current = new URL(pageUrl);
      dest = new URL(href, pageUrl);
    } catch (err) {
      return null;
    }
    if (dest.protocol !== "http:" && dest.protocol !== "https:") return null;
    var path = cleanPath(current.pathname || "/");
    var same = dest.hostname.toLowerCase() === current.hostname.toLowerCase();
    if (same && (dest.pathname === "/feed.xml" || dest.pathname.slice(-9) === "/feed.xml")) {
      return { name: "rss", props: { path: path } };
    }
    if (!same) {
      var host = cleanHost(dest.hostname);
      return host ? { name: "outbound", props: { host: host, path: path } } : null;
    }
    if (dest.pathname === current.pathname && dest.search === current.search && dest.hash) return null;
    return { name: "nav", props: { to: cleanPath(dest.pathname || "/"), path: path } };
  }

  function nextScroll(percent, seen) {
    seen = seen || {};
    var hit = [];
    var marks = [25, 50, 75, 100];
    for (var i = 0; i < marks.length; i++) {
      if (percent >= marks[i] && !seen[marks[i]]) hit.push(marks[i]);
    }
    return hit;
  }

  function scrollPercent(scrollY, viewport, docHeight) {
    var max = docHeight - viewport;
    if (max <= 0) return 100;
    var pct = (Number(scrollY) / max) * 100;
    if (pct < 0) return 0;
    if (pct > 100) return 100;
    return pct;
  }

  function nextEngaged(seconds, seen) {
    seen = seen || {};
    var hit = [];
    for (var i = 0; i < BUCKETS.length; i++) {
      if (seconds >= BUCKETS[i] && !seen[BUCKETS[i]]) hit.push(BUCKETS[i]);
    }
    return hit;
  }

  /* One-way "not me" link (draft, Face, 2026-12-23).
     Opening any page with ?notme=1 sets the same localStorage flag (skipgc = "t")
     that GoatCounter's count.js checks before every hit, pageview or event.
     It only ever sets the flag and never removes it, so opening the link twice
     leaves counting off. No cookie is used. */
  var NOTME_TEXT_SET = "Not counted: this browser is now left out of the visit count.";
  var NOTME_TEXT_ALREADY = "Not counted: this browser is left out of the visit count.";

  function isNotMeLink(search) {
    return /(?:^|[?&])notme=1(?:&|$)/.test(typeof search === "string" ? search : "");
  }

  function applyNotMe(win) {
    var out = { linked: false, skipped: false, justSet: false, storage: null };
    try { out.storage = win.localStorage || null; } catch (err) { out.storage = null; }
    out.linked = isNotMeLink(win.location && win.location.search);
    if (!out.storage) return out;
    try {
      var before = out.storage.getItem("skipgc") === "t";
      if (out.linked && !before) {
        out.storage.setItem("skipgc", "t");
        out.justSet = true;
      }
      out.skipped = out.storage.getItem("skipgc") === "t";
    } catch (err) { /* storage blocked: nothing is set, counting is unchanged */ }
    return out;
  }

  function showNotMeNote(win, state) {
    if (!state || !state.linked || typeof document === "undefined" || !document.body) return;
    if (document.getElementById("notme-note")) return;
    var note = document.createElement("div");
    note.id = "notme-note";
    note.setAttribute("role", "status");
    note.textContent = state.skipped ? (state.justSet ? NOTME_TEXT_SET : NOTME_TEXT_ALREADY)
      : "Counting is still on: this browser would not let the page save the opt-out.";
    var css = {
      position: "fixed", left: "12px", bottom: "12px", zIndex: "2147483647",
      maxWidth: "calc(100vw - 24px)", padding: "8px 12px",
      font: "16px/1.35 Georgia, serif", color: "#f2efe6", background: "#1b1b1b",
      border: "2px solid #c9a24a", borderRadius: "6px"
    };
    for (var k in css) note.style[k] = css[k];
    document.body.appendChild(note);
  }

  function liveSignals(win) {
    var nav = win.navigator || {};
    return signalsFrom({
      doNotTrack: nav.doNotTrack || win.doNotTrack || nav.msDoNotTrack,
      globalPrivacyControl: nav.globalPrivacyControl
    }, win.location, win.localStorage || null);
  }

  function emit(win, name, props) {
    var gc = win.goatcounter;
    var vars = goatcounterVars({ name: name, props: props });
    if (vars && gc && typeof gc.count === "function") gc.count(vars);
  }

  function watch(win) {
    if (typeof document === "undefined" || !win.location) return;
    var path = win.location.pathname || "/";
    var page = {
      path: path,
      hostname: win.location.hostname,
      missing: !!(document.body && document.body.classList.contains("missing"))
    };
    if (!collecting(ANALYTICS_CONFIG, liveSignals(win), page)) return;

    emit(win, "hop", { referrer: document.referrer || "", page: win.location.href });

    var seenScroll = {};
    function onScroll() {
      var doc = document.documentElement || document.body;
      var pct = scrollPercent(win.scrollY || win.pageYOffset || 0, win.innerHeight || 0, (doc && doc.scrollHeight) || 0);
      var marks = nextScroll(pct, seenScroll);
      for (var i = 0; i < marks.length; i++) {
        seenScroll[marks[i]] = true;
        emit(win, "scroll", { depth: marks[i], path: path });
      }
    }
    onScroll();
    win.addEventListener("scroll", onScroll, { passive: true });

    var article = document.querySelector("main.post");
    var end = article ? (article.querySelector(".prose") || article) : null;
    if (end) {
      var readSent = false;
      function onRead() {
        if (readSent) return;
        if (end.getBoundingClientRect().bottom <= (win.innerHeight || 0) + 8) {
          readSent = true;
          emit(win, "read", { path: path, title: document.title });
        }
      }
      onRead();
      win.addEventListener("scroll", onRead, { passive: true });
    }

    var visibleMs = 0;
    var lastTick = null;
    var seenTime = {};
    function onTime() {
      if (document.visibilityState === "hidden") {
        lastTick = null;
        return;
      }
      var now = Date.now();
      if (lastTick != null) visibleMs += now - lastTick;
      lastTick = now;
      var due = nextEngaged(Math.floor(visibleMs / 1000), seenTime);
      for (var n = 0; n < due.length; n++) {
        seenTime[due[n]] = true;
        emit(win, "engaged", { seconds: due[n], path: path });
      }
    }
    onTime();
    win.setInterval(onTime, 1000);
    document.addEventListener("visibilitychange", onTime);

    function onClick(clickEvent) {
      var node = clickEvent.target;
      var link = node && node.closest ? node.closest("a[href]") : null;
      if (!link && node && node.parentElement && node.parentElement.closest) link = node.parentElement.closest("a[href]");
      if (!link || !link.href) return;
      var click = classifyClick(link.href, win.location.href);
      if (!click) return;
      emit(win, click.name, click.props);
    }
    document.addEventListener("click", onClick);
    document.addEventListener("auxclick", onClick);
  }

  return {
    config: ANALYTICS_CONFIG,
    publicCsp: PUBLIC_CSP,
    countSettings: countSettings,
    eventPath: eventPath,
    hopPath: hopPath,
    goatcounterVars: goatcounterVars,
    campaignFromSearch: campaignFromSearch,
    classifyClick: classifyClick,
    nextScroll: nextScroll,
    scrollPercent: scrollPercent,
    nextEngaged: nextEngaged,
    signalsFrom: signalsFrom,
    applyNotMe: applyNotMe,
    isNotMeLink: isNotMeLink,
    showNotMeNote: showNotMeNote,
    watch: watch
  };
});
