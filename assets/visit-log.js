/*
 * visit-log.js  --  page script for the private visit log.
 * Events go to https://log.aj-ferguson.com/v. No cookie is set.
 *
 * Sends small visit events to the visit logger (logger/visit_logger.py):
 *   enter, hop (arrived from another page on this site), scroll (25/50/75/100),
 *   engaged (visible-time floors 30/60/120/300 s), read (end of a post reached),
 *   outbound (left for another site by a link), leave (tab hidden or page left).
 *
 * No cookie. Does not write sessionStorage or IndexedDB.
 * It READS the existing opt-out flag "skipgc" that GoatCounter already keeps,
 * so a browser AJ excluded from GoatCounter is not logged here either.
 * Since 2026-12-23 it also WRITES that same "skipgc" flag when the page is opened
 * with ?notme=1, so a later page stays excluded even if GoatCounter's script is not
 * on the page (Shiv review item 8). That is the one localStorage write, and it is
 * the flag GoatCounter's own opt-out already uses. No other storage is written.
 * Also skips: ?analytics=0, Do Not Track, Global Privacy Control, /admin, and
 * local/private hosts (unless the script tag says data-local-test="1", which is
 * only for the local test copy).
 *
 *   <script src="/assets/visit-log.js" data-endpoint="https://<public-endpoint>/v"></script>
 */
(function () {
  "use strict";
  if (typeof document === "undefined" || !window.location) return;

  var me = document.currentScript;
  var ENDPOINT = me && me.getAttribute("data-endpoint");
  var LOCAL_TEST = !!(me && me.getAttribute("data-local-test") === "1");
  if (!ENDPOINT) return;

  var loc = window.location;
  var nav = window.navigator || {};

  function isLocalHost(h) {
    h = String(h || "").toLowerCase();
    return h === "localhost" || h === "::1" || h === "[::1]" || h === "0.0.0.0" ||
      /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h);
  }
  function isNotMeLink() {
    return /(?:^|[?&])notme=1(?:&|$)/.test(loc.search || "");
  }
  // ?notme=1 is remembered in this browser with GoatCounter's own opt-out flag, so later
  // pages without ?notme=1 stay excluded even when GoatCounter is not on the page.
  function rememberNotMe() {
    if (!isNotMeLink()) return;
    try {
      if (window.localStorage) window.localStorage.setItem("skipgc", "t");
    } catch (e) { /* storage blocked: only this page load stays excluded */ }
  }
  function optedOut() {
    if (/(?:^|[?&])analytics=0(?:&|$)/.test(loc.search || "")) return true;
    if (/(?:^|[?&])notme=1(?:&|$)/.test(loc.search || "")) return true;
    var dnt = nav.doNotTrack || window.doNotTrack || nav.msDoNotTrack;
    if (dnt === "1" || dnt === "yes") return true;
    if (nav.globalPrivacyControl === true || nav.globalPrivacyControl === "1") return true;
    try {
      // read-only look at GoatCounter's own opt-out flag
      if (window.localStorage && window.localStorage.getItem("skipgc") === "t") return true;
    } catch (e) { /* storage blocked: nothing to read */ }
    return false;
  }
  var path = loc.pathname || "/";
  if (path === "/admin" || path.indexOf("/admin/") === 0) return;
  if (isLocalHost(loc.hostname) && !LOCAL_TEST) return;
  rememberNotMe();
  if (optedOut()) return;

  // Random id for this page load only, held in a variable. Never stored, never reused.
  var pageLoad = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  function cleanRef(r) {
    if (!r) return "";
    try {
      var u = new URL(r);
      // keep origin + path; drop query strings, which can carry private terms
      return u.origin + u.pathname;
    } catch (e) { return ""; }
  }

  function send(ev, extra, leaving) {
    if (optedOut()) return; // re-check in case the visitor opted out mid-visit
    var body = {
      e: ev,
      p: path,
      r: cleanRef(document.referrer),
      vs: Math.round(visibleMs / 100) / 10,
      sw: (window.screen && window.screen.width) || 0,
      sh: (window.screen && window.screen.height) || 0,
      pl: pageLoad
    };
    if (extra) for (var k in extra) body[k] = extra[k];
    var text = JSON.stringify(body);
    try {
      if (leaving && nav.sendBeacon) {
        // text/plain avoids a CORS preflight, which cannot complete while a page unloads
        if (nav.sendBeacon(ENDPOINT, new Blob([text], { type: "text/plain" }))) return;
      }
      if (window.fetch) {
        fetch(ENDPOINT, {
          method: "POST",
          body: text,
          headers: { "Content-Type": "text/plain" },
          keepalive: true,
          credentials: "omit",
          mode: "cors"
        }).catch(function () {});
        return;
      }
      if (nav.sendBeacon) nav.sendBeacon(ENDPOINT, new Blob([text], { type: "text/plain" }));
    } catch (e) { /* never break the page */ }
  }

  // visible time
  var visibleMs = 0, lastTick = null;
  function tick() {
    if (document.visibilityState === "hidden") { lastTick = null; return; }
    var now = Date.now();
    if (lastTick != null) visibleMs += now - lastTick;
    lastTick = now;
  }

  // arrival
  var ref = document.referrer || "";
  var internalFrom = "";
  try {
    if (ref) {
      var ru = new URL(ref);
      if (ru.origin === loc.origin && ru.pathname !== path) internalFrom = ru.pathname;
    }
  } catch (e) {}
  tick();
  if (internalFrom) send("hop", { to: internalFrom + ">" + path });
  else send("enter");

  // scroll depth
  var marks = [25, 50, 75, 100], seenScroll = {};
  function onScroll() {
    var doc = document.documentElement || document.body;
    var vh = window.innerHeight || 0;
    var h = (doc && doc.scrollHeight) || 0;
    var pct = h - vh <= 0 ? 100 : Math.max(0, Math.min(100, ((window.scrollY || window.pageYOffset || 0) / (h - vh)) * 100));
    for (var i = 0; i < marks.length; i++) {
      if (pct >= marks[i] && !seenScroll[marks[i]]) { seenScroll[marks[i]] = true; send("scroll", { d: marks[i] }); }
    }
  }

  // read finished: bottom of the post text reached
  var article = document.querySelector("main.post");
  var end = article ? (article.querySelector(".prose") || article) : null;
  var readSent = false;
  function onRead() {
    if (!end || readSent) return;
    if (end.getBoundingClientRect().bottom <= (window.innerHeight || 0) + 8) { readSent = true; send("read"); }
  }

  // engaged-time floors
  var buckets = [30, 60, 120, 300], seenTime = {};
  function onTime() {
    tick();
    var s = Math.floor(visibleMs / 1000);
    for (var i = 0; i < buckets.length; i++) {
      if (s >= buckets[i] && !seenTime[buckets[i]]) { seenTime[buckets[i]] = true; send("engaged", { to: String(buckets[i]) }); }
    }
  }

  // clicks: outbound links and internal links
  function onClick(e) {
    var node = e.target;
    var a = node && node.closest ? node.closest("a[href]") : null;
    if (!a || !a.href) return;
    try {
      var d = new URL(a.href, loc.href);
      if (d.protocol !== "http:" && d.protocol !== "https:") return;
      if (d.hostname.toLowerCase() !== loc.hostname.toLowerCase()) send("outbound", { to: d.hostname }, true);
    } catch (err) {}
  }

  // leave: tab hidden or page going away
  var leftSent = false;
  function onLeave() {
    tick();
    if (leftSent) return;
    leftSent = true;
    send("leave", { d: maxDepth() }, true);
  }
  function maxDepth() {
    var m = 0;
    for (var i = 0; i < marks.length; i++) if (seenScroll[marks[i]]) m = marks[i];
    return m;
  }

  function boot() {
    onScroll(); onRead();
    window.addEventListener("scroll", function () { onScroll(); onRead(); }, { passive: true });
    window.setInterval(onTime, 1000);
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") onLeave();
      else { leftSent = false; lastTick = Date.now(); }
    });
    window.addEventListener("pagehide", onLeave);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
