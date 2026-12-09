/*
 * Extra visit events for GoatCounter.
 *
 * assets/count.js is GoatCounter's own script, unmodified. It sends the
 * pageview, forwards the query string (utm_campaign, utm_source, ref), and
 * honors https://aj-ferguson.com/#toggle-goatcounter. This file only adds
 * events. Load it first so window.goatcounter is set before count.js runs.
 *
 * Nothing is sent until both of these are filled in:
 *
 *   provider   null or "goatcounter" ("umami" is optional; its free plan has no send API)
 *   siteId     GoatCounter site code (the CODE in https://CODE.goatcounter.com)
 *              or, for Umami, the website id
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof document === "undefined" || !root.location) return;
  var nav = root.navigator || {};
  var signals = api.signalsFrom({
    doNotTrack: nav.doNotTrack || root.doNotTrack || nav.msDoNotTrack,
    globalPrivacyControl: nav.globalPrivacyControl
  }, root.location, null);
  root.goatcounter = api.countSettings(api.config, signals, {
    path: root.location.pathname || "/",
    hostname: root.location.hostname,
    missing: !!(document.body && document.body.classList.contains("missing"))
  });
  var boot = function () { api.watch(root); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var ANALYTICS_CONFIG = {
    provider: null,
    siteId: null
  };

  var PUBLIC_CSP = "default-src 'self'; base-uri 'self'; form-action 'none'; object-src 'none'; script-src 'self' https://gc.zgo.at; style-src 'self'; font-src 'self'; img-src 'self' https://*.goatcounter.com https://gc.zgo.at; media-src 'self'; connect-src 'self' https://*.goatcounter.com https://gc.zgo.at https://cloud.umami.is https://api-gateway.umami.dev; upgrade-insecure-requests";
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
    if (provider === "umami") {
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : "";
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
        if (storage.getItem("umami.disabled")) optOut = true;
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

  function requestFor(config, event, context, signals) {
    context = context || {};
    var page = { path: (event && event.props && event.props.path) || context.path || "/", hostname: context.hostname };
    if (!collecting(config, signals, page) || !config || config.provider !== "umami") return null;
    if (!event) return null;
    var props = event.props || {};
    var path = cleanPath(props.path || context.path || "/");
    var search = "";
    if (event.name === "pageview" && context.search) {
      search = context.search.charAt(0) === "?" ? context.search : "?" + context.search;
    }
    var payload = {
      website: siteCode("umami", config.siteId),
      hostname: context.hostname || "",
      url: path + (event.name === "pageview" ? search : ""),
      title: props.title || "",
      referrer: ""
    };
    if (event.name !== "pageview") {
      var encoded = eventPath(event.name, props);
      if (!encoded) return null;
      payload.name = encoded.length <= 50 ? encoded : encoded.slice(0, encoded.indexOf(":"));
      payload.data = { path: encoded };
    }
    return {
      provider: "umami",
      method: "POST",
      url: "https://api-gateway.umami.dev/api/send",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "event", payload: payload }),
      credentials: "omit"
    };
  }

  function liveSignals(win) {
    var nav = win.navigator || {};
    return signalsFrom({
      doNotTrack: nav.doNotTrack || win.doNotTrack || nav.msDoNotTrack,
      globalPrivacyControl: nav.globalPrivacyControl
    }, win.location, null);
  }

  function emit(win, name, props) {
    var event = { name: name, props: props };
    if (ANALYTICS_CONFIG.provider === "goatcounter") {
      var gc = win.goatcounter;
      var vars = goatcounterVars(event);
      if (vars && gc && typeof gc.count === "function") gc.count(vars);
      return;
    }
    var nav = win.navigator || {};
    var screen = win.screen && win.screen.width && win.screen.height ? win.screen.width + "x" + win.screen.height : "";
    var req = requestFor(ANALYTICS_CONFIG, event, {
      hostname: win.location.hostname,
      language: nav.language || "",
      screen: screen,
      search: win.location.search || ""
    }, liveSignals(win));
    if (!req || typeof win.fetch !== "function") return;
    win.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      credentials: "omit",
      keepalive: true,
      mode: "cors",
      cache: "no-store"
    }).catch(function () {});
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

    if (ANALYTICS_CONFIG.provider === "umami") {
      emit(win, "pageview", { path: path, title: document.title });
      if (page.missing) emit(win, "404", { path: path });
    }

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
    requestFor: requestFor,
    watch: watch
  };
});
