/* The page tracker: one file, copied into every project.
     <script defer src="/track.js" data-to="https://site-analytics.<account>.workers.dev/hit"></script>
   (data-ref: the ?ref tag, for a page that has already tidied its address.)
   (data-detail="team": on a page like /team/?team=arsenal, also counts "team arsenal".)
   Sends one record when a page opens and one when it is left: the time it was really visible, how far
   it was scrolled, and how fast it loaded. Page errors are sent too. No cookies, no stored ids: the
   page-view id lives only in memory, to join the two records.
   track("film rated") in a page's own code counts an action that matters.
   ?notrack on any page switches counting off in this browser, ?track switches it on again.        */
window.track = function () {};   // stays harmless when counting is off
(function () {
  "use strict";
  var me = document.currentScript, to = me && me.getAttribute("data-to");
  if (!to || !navigator.sendBeacon || navigator.webdriver) return;
  var query = new URLSearchParams(location.search), off = false;
  try {
    if (query.has("notrack")) localStorage.setItem("no-analytics", "1");
    if (query.has("track")) localStorage.removeItem("no-analytics");
    off = Boolean(localStorage.getItem("no-analytics"));
  } catch (e) { /* storage blocked: count as usual */ }
  if (off || navigator.doNotTrack === "1" || navigator.globalPrivacyControl) return;   // the browser asked not to be counted

  function send(data) { try { navigator.sendBeacon(to, JSON.stringify(data)); } catch (e) { /* never disturb the page */ } }
  function id() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

  // ms (optional): how long it took, for work done on the visitor's own device
  window.track = function (name, ms) { send({ t: "action", id: view ? view.id : "", ms: typeof ms === "number" ? Math.round(ms) : undefined, n: String(name).toLowerCase().replace(/[^a-z0-9. -]+/g, " ").trim().slice(0, 40) }); };
  // counted without extra code: anything marked data-track="name", downloads, email links and links to other sites
  addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-track], a[href]");
    if (!a) return;
    var name = a.getAttribute("data-track"), file = /([^/]+)\.(pdf|csv|zip|docx?|xlsx?)$/i.exec(a.pathname || "");
    if (name) window.track(name);
    else if (a.protocol === "mailto:") window.track("email link");
    else if (file) window.track((a.hasAttribute("download") ? "downloaded " : "opened ") + file[1].replace(/_/g, " "));
    else if (a.host && a.host !== location.host) window.track("opened " + a.host.replace(/^www\./, ""));
  }, true);

  var view = null, first = true, vitals = {}, errors = 0;

  function open(referrer) {
    view = { id: id(), path: location.pathname, shown: 0, since: document.visibilityState === "visible" ? performance.now() : null, scroll: 0, sent: -1 };
    send({ p: view.path, r: referrer, s: first && me.getAttribute("data-ref") || query.get("ref") || query.get("utm_source") || "", w: innerWidth, id: view.id });
    measure();
  }
  function visible() { return view.shown + (view.since === null ? 0 : performance.now() - view.since); }
  function measure() {
    var full = document.documentElement.scrollHeight;
    if (view && full) view.scroll = Math.max(view.scroll, Math.min(100, Math.round((scrollY + innerHeight) / full * 100)));
  }
  // sent each time the page is hidden, because phones often never say "closed"; the Worker keeps the latest
  function report() {
    if (!view) return;
    var seconds = Math.round(visible() / 1000);
    if (seconds === view.sent) return;
    view.sent = seconds;
    var data = { t: "leave", id: view.id, d: seconds, sc: view.scroll };
    if (first) { for (var k in vitals) data[k] = vitals[k]; }     // loading speed belongs to the page that loaded
    send(data);
  }

  addEventListener("scroll", measure, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (!view) return;
    if (document.visibilityState === "hidden") {
      if (view.since !== null) { view.shown += performance.now() - view.since; view.since = null; }
      report();
    } else if (view.since === null) view.since = performance.now();
  });
  addEventListener("pagehide", report);

  // apps that change page without loading: a new address path is a new page view
  function moved() {
    if (!view || location.pathname === view.path) return;
    report(); first = false; query = new URLSearchParams(""); open("");
  }
  // (replaceState only rewrites the current page's address, so it is not a new view)
  var push = history.pushState;
  history.pushState = function () { var out = push.apply(this, arguments); setTimeout(moved, 0); return out; };
  addEventListener("popstate", function () { setTimeout(moved, 0); });

  // Core Web Vitals: largest paint, layout shift, slowest response to a tap or key; and the server's first byte
  function observe(type, fn, extra) {
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(fn); }).observe(Object.assign({ type: type, buffered: true }, extra)); } catch (e) { /* not supported */ }
  }
  observe("largest-contentful-paint", function (e) { vitals.lcp = Math.round(e.startTime); });
  var shift = 0, windowSum = 0, windowStart = 0, windowLast = 0;
  observe("layout-shift", function (e) {
    if (e.hadRecentInput) return;
    if (windowSum && e.startTime - windowLast < 1000 && e.startTime - windowStart < 5000) windowSum += e.value;
    else { windowSum = e.value; windowStart = e.startTime; }
    windowLast = e.startTime; shift = Math.max(shift, windowSum); vitals.cls = Math.round(shift * 1000) / 1000;
  });
  observe("event", function (e) { if (e.interactionId) vitals.inp = Math.max(vitals.inp || 0, Math.round(e.duration)); }, { durationThreshold: 40 });
  var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
  if (nav && nav.responseStart > 0) vitals.ttfb = Math.round(nav.responseStart);
  vitals.cls = vitals.cls || 0;

  // errors in this site's own code; browser extensions and other sites' scripts are left out
  function problem(message, file, line) {
    if (errors >= 5 || !message) return;
    errors++;
    send({ t: "error", p: location.pathname, m: String(message).slice(0, 200), f: String(file || "").split("?")[0].replace(location.origin, "").slice(0, 100) + (line ? ":" + line : "") });
  }
  addEventListener("error", function (e) { if (e.filename && e.filename.indexOf(location.origin) === 0) problem(e.message, e.filename, e.lineno); });
  addEventListener("unhandledrejection", function (e) {
    var stack = String(e.reason && e.reason.stack || "");
    if (stack.indexOf(location.origin) !== -1) problem(e.reason && e.reason.message, "promise");
  });

  function start() {
    open(document.referrer);
    var detail = me.getAttribute("data-detail"), value = detail && query.get(detail);
    if (value) window.track((detail === "m" ? "match" : detail) + " " + value);
  }
  if (document.prerendering) document.addEventListener("prerenderingchange", start, { once: true });
  else start();
})();
