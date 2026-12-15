/* Z6 tour app. Plain JS, no dependencies besides vendored Pannellum. */
(function () {
  "use strict";
  var T = window.TOUR, W = window.__WIRE3D || null, TILES = window.TOUR_TILES || {};
  /* Feature flags. Set window.TOUR_FEATURES = { requestForm: true } (for example in data/tour.js) to turn a feature on.
     requestForm: the "Request info" button and form (request-form.js). Off until a real contact line is supplied by the owner;
     enable it only once that contact line exists and the form is wired to it. While off, request-form.js is never loaded and nothing of the form is in the page. */
  var FEATURES = Object.assign({ requestForm: false }, window.TOUR_FEATURES || {});
  var requestOn = !!FEATURES.requestForm;
  /* One setting drives the Contact button: a tel:, mailto: or https: link. Empty means the button stays hidden (no contact has been given yet). */
  var TOUR_CONFIG = Object.assign({ contact: "" }, window.TOUR_CONFIG || {});
  var SHORTQ = matchMedia("(orientation:landscape) and (max-height:30rem)");
  var $ = function (id) { return document.getElementById(id); };
  var RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var byId = {}; T.scenes.forEach(function (s, i) { byId[s.id] = s; s.idx = i; });
  var N = T.scenes.length, viewer = null, cur = null, loading = false, pending = null;
  var params = new URLSearchParams(location.search);
  var live = function (t) { $("live").textContent = ""; setTimeout(function () { $("live").textContent = t; }, 30); };
  var toast = function (t) { var e = $("toast"); e.textContent = t; e.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove("show"); }, 2200); };
  var ROOMS = window.TOUR_ROOMS || {};
  var label = function (s) { return ROOMS[s.id] || (/^Stop \d+$/.test(s.label || "") ? "View " + (s.idx + 1) : s.label); };
  var num = function (v, d) { v = parseFloat(v); return isFinite(v) ? v : d; };
  document.title = T.title + " · 360° walkthrough"; $("title").textContent = T.title;

  /* ---------- facts.json adapter: structured schema v1.x + legacy sections format + flat object ---------- */
  var CAT = { location: "Location", ownership: "Ownership & title", legal: "Legal & parcel", size: "Lot & building size", building: "Building & construction", zoning: "Zoning & allowed uses", tax: "Taxes & value", flood: "Flood & hazards", environmental: "Environmental", utilities: "Utilities", permits: "Permits", schools: "Schools", hoa: "Association", easements: "Easements & restrictions", parking: "Parking & access", ada: "Accessibility", traffic: "Traffic & visibility", amenities: "Nearby", transit: "Walk & transit", airspace: "Drone airspace", systems: "Building systems", condition: "Condition", leases: "Leases & income", expenses: "Operating expenses", listing: "Listing & price", scan: "From the 3D tour" };
  var FactsAdapter = {
    adapt: function (raw) {
      if (!raw || typeof raw !== "object") return null;
      if (raw.schema_version && Array.isArray(raw.facts)) return FactsAdapter.structured(raw);
      if (raw.sections && Array.isArray(raw.sections)) return { title: (raw.property && raw.property.name) || T.title, subtitle: null, headsUp: [], known: raw.sections.map(function (s) { return { title: s.title, items: (s.items || []).filter(function (it) { return it.value != null && it.value !== ""; }).map(function (it) { return { label: it.label, value: it.value + (it.unit ? " " + it.unit : "") }; }) }; }).filter(function (s) { return s.items.length; }), ask: [], research: [] };
      return { title: T.title, subtitle: null, headsUp: [], known: [{ title: "Details", items: Object.keys(raw).filter(function (k) { return raw[k] != null && typeof raw[k] !== "object"; }).map(function (k) { return { label: k.replace(/_/g, " "), value: String(raw[k]) }; }) }], ask: [], research: [] };
    },
    structured: function (j) {
      var major = parseInt(j.schema_version, 10); if (major !== 1) console.warn("facts schema " + j.schema_version + " not fully supported");
      var p = j.property || {}, type = p.property_type, groups = {}, order = [], ask = [], research = [], glance = [], captured = null;
      var PLAIN = { "legal.survey_available": "Recent land survey (ALTA)?", "environmental.phase1_esa": "Environmental site check (Phase I) on file?", "expenses.cam": "Shared building costs (CAM) per sq ft?" };
      var SHORTL = { "scan.ceiling_height": "Ceiling height" };
      var addr = p.matched_address || p.input_address; if (addr) glance.push({ label: "Address", value: addr });
      if (type && type !== "unknown") glance.push({ label: "Type", value: type.charAt(0).toUpperCase() + type.slice(1) });
      (j.facts || []).forEach(function (f) {
        if (f.applies_to && type && type !== "unknown" && f.applies_to !== "both" && f.applies_to !== type) return;
        if (f.status === "unknown" || f.value == null) { (f.source_type === "owner" ? ask : research).push({ id: f.id, label: PLAIN[f.id] || f.label, how: f.how_to_get }); return; }
        glance.push({ label: SHORTL[f.id] || String(f.label).replace(/\?$/, ""), value: f.display, estimate: f.status === "estimate" }); if (f.source_type === "scan" && f.as_of && !captured) captured = f.as_of;
        var c = f.category || "other"; if (!groups[c]) { groups[c] = []; order.push(c); }
        groups[c].push({ label: f.label, value: f.answer || f.display, short: f.display, estimate: f.status === "estimate", source: f.source_name, url: /^https?:\/\//.test(f.source_url || "") ? f.source_url : null, notes: f.notes });
      });
      return { title: p.matched_address || p.input_address || T.title, subtitle: p.property_type && p.property_type !== "unknown" ? p.property_type.charAt(0).toUpperCase() + p.property_type.slice(1) + " property" : null,
        headsUp: (j.heads_up || []).map(function (h) { return { title: h.title, detail: h.detail, severity: h.severity }; }),
        known: order.map(function (c) { return { title: CAT[c] || c, items: groups[c] }; }), ask: ask, research: research,
        glance: glance.concat(captured ? [{ label: "Captured", value: new Date(captured + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) }] : []) };
    }
  };
  window.TourFacts = FactsAdapter;
  function el(t, cls, txt, parent) { var e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (parent) parent.appendChild(e); return e; }
  function renderFacts(f) {
    var box = $("facts"); box.textContent = ""; box.className = "facts";
    if (!f) { el("p", null, "Property details are on the way.", box); return; }
    function valText(dd, v) { var m = /^(.*\S)\s+(\([^()]*\))$/.exec(String(v == null ? "" : v)); var sp = el("span", "val", m ? m[1] + " " : v, dd); if (m) el("span", "nw", m[2], sp); }
    var gl = f.glance || [];
    if (gl.length) { el("h3", "glh", "At a glance", box); var g = el("dl", "glance", null, box);
      gl.forEach(function (it) { var row = el("div", "grow", null, g); el("dt", null, it.label, row); var dd = el("dd", null, null, row); valText(dd, it.value); if (it.estimate) el("span", "badge", "Estimate", dd); }); }
    else if (f.title && f.title !== T.title) el("p", "addr", f.title, box);
    if (f.headsUp.length) { el("h3", null, "Good to know", box); f.headsUp.forEach(function (h) { var d = el("details", "heads " + (h.severity || ""), null, box); el("summary", null, h.title, d); el("p", null, h.detail, d); }); }
    f.known.forEach(function (sec) {
      var d = el("details", "sec", null, box); var sm = el("summary", null, null, d); el("span", null, sec.title, sm); el("span", "count", sec.items.length, sm);
      var dl = el("dl", null, null, d);
      sec.items.forEach(function (it) { var row = el("div", "row fact", null, dl); el("dt", null, it.label, row); var dd = el("dd", null, null, row); valText(dd, it.value);
        if (it.estimate || it.url) { var m = el("span", "meta", null, dd); if (it.estimate) el("span", "badge", "Estimate", m); if (it.url) { var a = el("a", null, "Source", m); a.href = it.url; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", "Source: " + (it.source || "record") + " (opens in a new tab)"); } } });
    });
    if (f.ask.length) {
      var dq = el("details", "sec ask", null, box); var sq = el("summary", null, null, dq); el("span", null, requestOn ? "Ask the owner" : "Still to confirm", sq); el("span", "count", f.ask.length, sq);
      el("p", "sub", requestOn ? "These haven't been confirmed yet. Send them over and we'll get answers for you." : "These haven't been confirmed yet.", dq);
      var ul = el("ul", null, null, dq); f.ask.forEach(function (q) { el("li", null, q.label, ul); });
      if (requestOn) { var btn = el("button", "pill", "Ask about these", dq); btn.type = "button";
      btn.onclick = function () { openRequest("I'd like to know:\n" + f.ask.slice(0, 8).map(function (q) { return "• " + q.label; }).join("\n")); }; }
    }
    if (f.research.length) { var d2 = el("details", "sec research", null, box); var s2 = el("summary", null, null, d2); el("span", null, "Still being looked up", s2); el("span", "count", f.research.length, s2);
      var ul2 = el("ul", null, null, d2); f.research.forEach(function (q) { el("li", null, q.label, ul2); }); }
  }
  var factsLoaded = false;
  function loadFacts() {
    if (factsLoaded) return; factsLoaded = true;
    var url = params.get("facts"); if (!url || /^[a-z]+:|\.\./i.test(url)) url = null;
    var src = (location.protocol === "file:" || !window.fetch) ? Promise.resolve(window.TOUR_FACTS) : fetch(url || "facts.json").then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { return url ? null : window.TOUR_FACTS; });
    src.then(function (j) { renderFacts(FactsAdapter.adapt(j)); });
  }

  /* ---------- Room cards ---------- */
  function renderCard() {
    var c = (window.TOUR_CARDS || {})[cur], box = $("roomCard"); box.textContent = "";
    if (!c) { el("p", null, "More about this space is on the way.", box); return; }
    el("p", "eyebrow", label(byId[cur]), box); el("h3", "headline", c.headline, box); if (c.note) el("p", null, c.note, box);
    if (c.fields && c.fields.length) { var dl = el("dl", null, null, box); c.fields.forEach(function (f) { var row = el("div", "row", null, dl); el("dt", null, f.label, row); el("dd", null, f.value, row); }); }
  }

  /* ---------- measure data: camera height above floor (scan units are metres) ---------- */
  /* Scale: fused metres-per-tour-unit (data/scale.js). Camera height = (stop y - floor y) x k. */
  var SC = window.TOUR_SCALE || null, K = SC ? SC.k : null;
  function camHeight(id) { if (!K || !W || !W.stops || !W.stops[id]) return null; var fy = typeof SC.floor_y === "number" ? SC.floor_y : W.floor; var h = (W.stops[id][1] - fy) * K; return h > 0.4 && h < 5 ? h : null; }
  function ftinRaw(m) { var inch = Math.round(m * 39.3701); return Math.floor(inch / 12) + " ft " + (inch % 12) + " in"; }
  function fmtLen(m) { return SC && SC.measured ? ftinRaw(m) + " · Measured" : "about " + ftinRaw(m) + " (±" + (SC ? SC.pct : 5) + "%)"; }
  window.tourScale = { k: K, ceiling: SC && SC.ceiling_m, fmt: fmtLen };

  /* ---------- Pannellum ---------- */
  var arrowSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  function hsTip(div, a) {
    var t = byId[a.target];
    div.setAttribute("role", "button"); div.tabIndex = 0; div.setAttribute("data-yaw", a.yaw);
    var dist = K && a.distance_m ? " · about " + Math.max(1, Math.round(a.distance_m * K * 3.281)) + " ft" : "";
    var nm = label(t), pill = (window.TOUR_ROOMS_SHORT || {})[t.id] || nm;
    /* The accessible name must contain the text the pill shows (voice control says what it sees), so add the short name when the full name does not already include it.
       Plain words, not brackets: name-matching tools ignore bracketed text. */
    var flat = function (x) { return " " + x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " "; };
    var named = flat(nm).indexOf(flat(pill)) < 0 ? nm + ", shown as " + pill : nm;
    div.setAttribute("aria-label", "Walk to " + named + (dist ? ", about " + Math.max(1, Math.round(a.distance_m * K * 3.281)) + " feet" : ""));
    div.innerHTML = '<div class="ring">' + arrowSvg + '</div><div class="tip" aria-hidden="true"></div><div class="lbl" aria-hidden="true"></div>'; div.querySelector(".tip").textContent = label(t) + dist;
    div.querySelector(".lbl").textContent = (window.TOUR_ROOMS_SHORT || {})[t.id] || label(t);  /* short room name from the room data, shown when arrows sit close together */
    div.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); go(a.target, a.targetYaw); } });
  }
  /* file:// support: WebGL rejects file:// images, so tiles come from per-stop JS bundles as data URIs. */
  var FILE = location.protocol === "file:";
  if (FILE) {
    var desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    Object.defineProperty(HTMLImageElement.prototype, "src", { configurable: true, get: desc.get, set: function (v) {
      var m = typeof v === "string" && v.match(/tiles\/(s\d+)\/(\d+\/[a-z]\d+_\d+)\.jpg$/), D = window.__TILEDATA;
      desc.set.call(this, m && D && D[m[1]] && D[m[1]][m[2]] ? D[m[1]][m[2]] : v); } });
  }
  var bundles = {};
  function ensureTiles(id) { if (!FILE || !TILES[id]) return Promise.resolve(); if (window.__TILEDATA && window.__TILEDATA[id]) return Promise.resolve();
    return bundles[id] || (bundles[id] = new Promise(function (res) { var sc = document.createElement("script"); sc.src = "tiles/" + id + ".js"; sc.onload = res; sc.onerror = res; document.head.appendChild(sc); })); }
  function sceneCfg(s, yaw, pitch, hfov) {
    var m = TILES[s.id];
    var c = { yaw: yaw, pitch: pitch, hfov: hfov, minHfov: 30, maxHfov: 115, hotSpots: s.hotspots.map(function (h, i) {
      return { id: s.id + "_" + i, pitch: h.pitch, yaw: h.yaw, cssClass: "hs", createTooltipFunc: hsTip, createTooltipArgs: h,
        clickHandlerFunc: function (e, a) { if (!measuring) go(a.target, a.targetYaw); }, clickHandlerArgs: h };
    }) };
    if (m) { c.type = "multires"; c.multiRes = { basePath: "tiles/" + s.id, path: "/%l/%s%y_%x", fallbackPath: "/fallback/%s", extension: "jpg", tileResolution: m.tileResolution, maxLevel: m.maxLevel, cubeResolution: m.cubeResolution }; }
    else { c.type = "equirectangular"; c.panorama = "panos/" + s.id + ".jpg"; }
    return c;
  }
  var defPitch = innerHeight > innerWidth ? -18 : -10;
  function go(id, yaw, pitch, hfov) {
    if (!byId[id]) return;
    if (loading) { pending = [id, yaw, pitch, hfov]; return; }
    if (cur === id && viewer) return;
    var s = byId[id];
    if (FILE && TILES[id] && !(window.__TILEDATA && window.__TILEDATA[id])) { loading = true; ensureTiles(id).then(function () { loading = false; go(id, yaw, pitch, hfov); }); return; }
    loading = true; clearMeasure();
    yaw = yaw == null ? (s.initYaw || 0) : yaw;
    if (!viewer) {
      var scenes = {}; scenes[id] = sceneCfg(s, yaw, pitch == null ? defPitch : pitch, hfov || 100);
      viewer = pannellum.viewer("pano", { default: { firstScene: id, autoLoad: true, showControls: false, sceneFadeDuration: RM ? 0 : 300, keyboardZoom: true, mouseZoom: true, friction: 0.15, compass: false, showZoomCtrl: false, showFullscreenCtrl: false, autoRotate: false, strings: { loadingLabel: "Loading…" } }, scenes: scenes });
      viewer.on("load", onLoaded); viewer.on("error", function (e) { loading = false; console.error(e); });
      document.querySelector("#pano .pnlm-container") && document.querySelector("#pano .pnlm-container").removeAttribute("tabindex");
    } else {
      viewer.addScene(id, sceneCfg(s, yaw, pitch == null ? defPitch : pitch, hfov || viewer.getHfov()));
      viewer.loadScene(id, pitch == null ? defPitch : pitch, yaw, hfov || viewer.getHfov());
    }
    cur = id; updateUI(); watchLoad(id);
  }
  var watchT = 0;
  function watchLoad(id) {
    clearInterval(watchT); var t0 = Date.now();
    watchT = setInterval(function () { if (!loading || cur !== id) { clearInterval(watchT); return; }
      if (Date.now() - t0 > 150 && viewer.getScene() === id && viewer.isLoaded()) { clearInterval(watchT); onLoaded(); } }, 100);
  }
  function onLoaded() {
    if (!loading) return; loading = false; $("poster").hidden = true;
    if (pending) { var p = pending; pending = null; if (p[0] !== cur) { go.apply(null, p); return; } }
    var ok = !!camHeight(cur); $("btnMeasure").disabled = !ok; $("btnMeasureTop").disabled = !ok; $("btnMeasureTop").setAttribute("aria-label", ok ? "Measure (approximate)" : "Measure (not in this room)");
    $("btnMeasure").querySelector(".badge").textContent = ok ? (SC && SC.measured ? "Measured" : "Approximate") : "Not in this room";
    if (!ok && measuring) setMeasure(false);
  }
  window.tourGo = go; window.tourState = function () { return { cur: cur, loading: loading, pending: !!pending, viewer: viewer }; };

  /* ---------- UI updates ---------- */
  function updateUI() {
    var s = byId[cur];
    fitHead(s); $("stopCount").textContent = (s.idx + 1) + " of " + N;
    document.querySelectorAll("#stopGrid .card, #stripList .sth").forEach(function (b) { if (b.dataset.id === cur) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    scrollStrip();
    if (!$("p-plan").hidden) { if (planMode === "2d") buildPlan(); else { zoomPlanList(); if (m3) m3.mark(); } }
    if (!$("p-room").hidden) renderCard();
    live(label(s) + ", view " + (s.idx + 1) + " of " + N + ".");
    syncUrl();
  }
  /* r12b: below 360 px the top bar shows the short room name, so its height stays steady while walking; a no-break space keeps "·" with the word before it */
  /* r12c: the top bar is always one line and one height: the full room name if it fits, else the short name, else an ellipsis (below 360 px the short name comes first) */
  function fitHead(s) { var el = $("stopLabel"), full = label(s), sh = (window.TOUR_ROOMS_SHORT || {})[s.id] || full, c = innerWidth < 360 ? [sh] : [full, sh];
    for (var i = 0; i < c.length; i++) { el.textContent = c[i].replace(/ · /g, "\u00a0· "); if (el.scrollWidth <= el.clientWidth + 1) break; } }
  function refitHead() { if (cur) fitHead(byId[cur]); }
  addEventListener("resize", refitHead); if (document.fonts && document.fonts.ready) document.fonts.ready.then(refitHead); setTimeout(refitHead, 700);
  var urlT = 0;
  function syncUrl() { clearTimeout(urlT); urlT = setTimeout(function () { history.replaceState(null, "", shareUrl()); }, 400); }
  function shareUrl() {
    var u = new URL(location.href); u.search = ""; var q = new URLSearchParams(location.search);
    ["mode", "facts"].forEach(function (k) { if (q.get(k)) u.searchParams.set(k, q.get(k)); });
    u.searchParams.set("stop", cur);
    if (viewer && !loading) { u.searchParams.set("yaw", viewer.getYaw().toFixed(1)); u.searchParams.set("pitch", viewer.getPitch().toFixed(1)); u.searchParams.set("hfov", viewer.getHfov().toFixed(0)); }
    u.hash = ""; return u.toString();
  }
  function step(d) { var i = (byId[cur].idx + d + N) % N; go(T.scenes[i].id); }
  $("prev").onclick = function () { step(-1); }; $("next").onclick = function () { step(1); };

  /* ---------- Stops & photos grids ---------- */
  T.scenes.forEach(function (s) {
    var li = document.createElement("li"), b = document.createElement("button");
    b.type = "button"; b.className = "card"; b.dataset.id = s.id;
    b.innerHTML = '<img src="gallery/' + s.id + '-sm.webp" width="640" height="360" loading="lazy" decoding="async" alt=""><span>' + label(s) + "</span>";
    b.setAttribute("aria-label", "Go to " + label(s));
    b.onclick = function () { go(s.id); if (isPhone()) closeSheet(); };
    li.appendChild(b); $("stopGrid").appendChild(li);
    var li2 = document.createElement("li"), p = document.createElement("button");
    p.type = "button"; p.className = "card"; p.dataset.id = s.id;
    p.innerHTML = '<img src="gallery/' + s.id + '-sm.webp" width="640" height="360" loading="lazy" decoding="async" alt="Photo at ' + label(s) + '"><span>' + label(s) + "</span>";
    p.setAttribute("aria-label", "Open photo " + (s.idx + 1) + " of " + N + ", " + label(s));
    p.onclick = function () { openLightbox(s.idx, p); };
    li2.appendChild(p); $("photoGrid").appendChild(li2);
    var li3 = document.createElement("li"), t = document.createElement("button");
    t.type = "button"; t.className = "sth"; t.dataset.id = s.id; t.setAttribute("aria-label", (s.idx + 1) + ", " + label(s));
    t.innerHTML = '<img src="gallery/' + s.id + '-sm.webp" width="640" height="360" loading="lazy" decoding="async" alt="">';
    t.onclick = function () { go(s.id); };
    li3.appendChild(t); $("stripList").appendChild(li3);
  });
  /* Filmstrip (replaces the "1 of 20" pill): thumbnails with the current room outlined; the chevron collapses it to a slim previous / next pill. */
  function scrollStrip() { var l = $("stripList"), b = l.querySelector('.sth[aria-current="true"]'); if (!b || $("strip").classList.contains("collapsed") || !l.clientWidth) return; var li = b.parentNode; l.scrollLeft = Math.max(0, li.offsetLeft - (l.clientWidth - li.offsetWidth) / 2); }
  function setStrip(open) { $("strip").classList.toggle("collapsed", !open); var t = $("stripToggle"); t.setAttribute("aria-expanded", open ? "true" : "false"); t.setAttribute("aria-label", open ? "Hide filmstrip" : "Show filmstrip"); if (open) scrollStrip(); }
  $("stripToggle").onclick = function () { setStrip($("strip").classList.contains("collapsed")); };
  setStrip(!SHORTQ.matches && innerWidth >= 360);  /* r12b: collapsed on short landscape and below 360 px; the chevron reopens it */

  /* ---------- Floor plan: scan walls, dots at true positions, crowded spots grouped into chips (tap to zoom) ---------- */
  var cone = null, planZoom = null, PL = { pos: {}, full: null, labels: [] };
  (function () {
    if (W && W.stops) {
      T.scenes.forEach(function (s) { if (W.stops[s.id]) PL.pos[s.id] = [W.stops[s.id][0], W.stops[s.id][2]]; });
      var b = W.bounds.slice(); (W.labels || []).forEach(function (l) { b[1] = Math.min(b[1], l.pos[2] - 0.6); b[3] = Math.max(b[3], l.pos[2] + 0.6); });
      PL.full = [b[0] - 1.2, b[1] - 1.2, b[2] + 1.2, b[3] + 1.2];
      var tb = W.bounds, tm = 0.04 * Math.max(tb[2] - tb[0], tb[3] - tb[1]) + 0.35; PL.tight = [tb[0] - tm, tb[1] - tm, tb[2] + tm, tb[3] + tm];
      PL.labels = (W.rooms || []).concat(W.labels || []).map(function (r) { return { text: /^Room \(stop/.test(r.text) ? "Fitting room" : r.text, x: r.pos[0], y: r.pos[2] }; });
    } else { T.scenes.forEach(function (s) { if (s.map) PL.pos[s.id] = [s.map.x * 20, s.map.y * 20]; }); PL.full = [-1, -1, 21, 21]; }
  })();
  function planShort(s) { return (window.TOUR_ROOMS_SHORT || {})[s.id] || label(s); }
  function centerCur(cl) { cl.scrollLeft = 0; cl.scrollTop = 0; var cc = cl.querySelector(".cur"); if (!cc || !cl.clientWidth) return;
    if (getComputedStyle(cl).flexDirection === "column") { cl.scrollTop = Math.max(0, cc.getBoundingClientRect().top - cl.getBoundingClientRect().top - (cl.clientHeight - cc.offsetHeight) / 2); chipFade(); return; } /* r12b: short landscape stop list */
    cl.scrollLeft = Math.max(0, cc.getBoundingClientRect().left - cl.getBoundingClientRect().left - (cl.clientWidth - cc.offsetWidth) / 2); chipFade(); }
  /* r12b: edge fades on the short-landscape stop list show that it scrolls */
  /* r12c: zoomed row: stay left-aligned (nothing cut at the left) unless the current chip would be out of view; then scroll just far enough to show it */
  function revealCur(cl) { cl.scrollLeft = 0; cl.scrollTop = 0; var cc = cl.querySelector(".cur"); if (cc && cl.clientWidth) { var cr = cl.getBoundingClientRect(), r = cc.getBoundingClientRect();
    if (getComputedStyle(cl).flexDirection === "column") { if (r.bottom > cr.bottom - 4) cl.scrollTop = r.bottom - cr.bottom + 28; } else if (r.right > cr.right - 8) cl.scrollLeft = r.right - cr.right + 28; } chipFade(); }
  function chipFade() { var c = $("planChips"), col = getComputedStyle(c).flexDirection === "column", vis = c.clientWidth > 0;
    var v = vis && col && c.scrollHeight > c.clientHeight + 1, h = vis && !col && c.scrollWidth > c.clientWidth + 1;
    c.classList.toggle("fade-b", v && c.scrollTop + c.clientHeight < c.scrollHeight - 2); c.classList.toggle("fade-t", v && c.scrollTop > 2);
    c.classList.toggle("fade-r", h && c.scrollLeft + c.clientWidth < c.scrollWidth - 2); c.classList.toggle("fade-l", h && c.scrollLeft > 2); }
  $("planChips").addEventListener("scroll", chipFade, { passive: true });
  /* r12c: the fades follow the row whenever its chips or its size change (zoom, stop change, rotation) */
  (function () { var q = 0, again = function () { cancelAnimationFrame(q); q = requestAnimationFrame(chipFade); };
    if (window.MutationObserver) new MutationObserver(again).observe($("planChips"), { childList: true, attributes: true, attributeFilter: ["hidden"] });
    if (window.ResizeObserver) new ResizeObserver(again).observe($("planChips")); addEventListener("resize", again); })();
  function buildPlan() {
    var svg = $("plan"), NS = "http://www.w3.org/2000/svg"; svg.textContent = "";
    var mk = function (t, a, p) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); (p || svg).appendChild(e); return e; };
    var mini = !planZoom && (innerWidth < 380 || matchMedia("(orientation:landscape) and (max-height:30rem)").matches);
    var vb = planZoom ? planZoom.vb : (mini && PL.tight ? PL.tight : PL.full), vw = vb[2] - vb[0], vh = vb[3] - vb[1];
    svg.setAttribute("viewBox", vb[0] + " " + vb[1] + " " + vw + " " + vh);
    var br = svg.getBoundingClientRect(), ppu = br.width ? Math.min(br.width / vw, (br.height || 1e9) / vh) : 360 / vw, px = function (n) { return n / ppu; };
    svg.style.setProperty("--u", px(1));
    if (W && W.hall) mk("rect", { class: "hall", x: W.hall[0], y: W.hall[1], width: W.hall[2] - W.hall[0], height: W.hall[3] - W.hall[1] });
    if (W) (W.walls || []).forEach(function (w) { mk("line", { class: "wall" + (w.solid ? "" : " open"), x1: w.a[0], y1: w.a[1], x2: w.b[0], y2: w.b[1], "stroke-width": px(w.solid ? 2.5 : 1.5), "stroke-dasharray": w.solid ? "" : px(4) + " " + px(3) }); });
    cone = mk("path", { class: "cone" }); PL.ppu = ppu;
    // group spots closer than one 46 px target (single link)
    var ids = (planZoom ? planZoom.ids : T.scenes.map(function (s) { return s.id; })).filter(function (id) { return PL.pos[id]; });
    var R = px(23), groups = [];
    ids.forEach(function (id) { var p = PL.pos[id], hit = groups.filter(function (g) { return g.some(function (o) { return Math.hypot(PL.pos[o][0] - p[0], PL.pos[o][1] - p[1]) < 2 * R; }); });
      var g = [id]; hit.forEach(function (h) { g = g.concat(h); groups.splice(groups.indexOf(h), 1); }); groups.push(g); });
    if (planZoom) groups = ids.map(function (id) { return [id]; });
    svg.classList.toggle("mini", mini);
    function fillStops(list) { // one scrollable row with every stop, so the sheet itself never needs to scroll to reach a view
      var cl = $("planChips"); cl.textContent = ""; cl.hidden = false; cl.classList.add("row");
      list.forEach(function (id) { var c = document.createElement("button"); c.type = "button"; c.className = "chipbtn" + (id === cur ? " cur" : ""); c.textContent = (byId[id].idx + 1) + " · " + planShort(byId[id]);
        if (id === cur) c.setAttribute("aria-current", "true"); c.onclick = function () { go(id); }; cl.appendChild(c); });
      centerCur(cl);
    }
    if (!planZoom && groups.length < 2 && ids.length > 1) { // plan too small to give every stop its own 46 px target: the dense cluster becomes one tappable count badge that zooms in, the other stops are plain dots, the chip row below chooses any view
      var Rf = px(12), cl2 = [];
      ids.forEach(function (id) { var p = PL.pos[id], hit = cl2.filter(function (g) { return g.some(function (o) { return Math.hypot(PL.pos[o][0] - p[0], PL.pos[o][1] - p[1]) < 2 * Rf; }); });
        var g = [id]; hit.forEach(function (h) { g = g.concat(h); cl2.splice(cl2.indexOf(h), 1); }); cl2.push(g); });
      cl2.forEach(function (g) {
        if (g.length >= 3) {
          var x = 0, y = 0; g.forEach(function (id) { x += PL.pos[id][0]; y += PL.pos[id][1]; }); x /= g.length; y /= g.length;
          var names = g.map(function (id) { return planShort(byId[id]); });
          var bg = mk("g", { class: "dot chip", tabindex: "0", role: "button", "data-ids": g.join(" "), "aria-label": "+" + g.length + " views here: " + names.join(", ") + ". Zoom in" });
          mk("circle", { class: "hit", cx: x, cy: y, r: px(24) }, bg); mk("circle", { class: "v", cx: x, cy: y, r: px(13) }, bg);
          var tx = mk("text", { x: x, y: y, "font-size": px(11) }, bg); tx.textContent = "+" + g.length;
          var zoom = function () { zoomPlan(g); }; bg.addEventListener("click", zoom); bg.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); zoom(); } });
          if (g.indexOf(cur) >= 0) { bg.classList.add("cur"); bg.setAttribute("aria-current", "true"); }
          g.forEach(function (id) { PL.pos[id + "_draw"] = [x, y]; });
        } else g.forEach(function (id) { var dg = mk("g", { class: "dot mini" + (id === cur ? " cur" : ""), "aria-hidden": "true" }); mk("circle", { class: "v", cx: PL.pos[id][0], cy: PL.pos[id][1], r: px(id === cur ? 6 : 4.5) }, dg); PL.pos[id + "_draw"] = PL.pos[id]; });
      });
      PL.items = []; fillStops(ids);
      return;
    }
    // centroids, then push apart any two items that still collide
    var items = groups.map(function (g) { var x = 0, y = 0; g.forEach(function (id) { x += PL.pos[id][0]; y += PL.pos[id][1]; }); return { ids: g, x: x / g.length, y: y / g.length }; });
    for (var it = 0; it < 80; it++) items.forEach(function (A, i) { items.slice(i + 1).forEach(function (B) { var dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 0.001, m = 2 * R + px(2);
      if (d < m) { var k = (m - d) / 2 / d; A.x -= dx * k; A.y -= dy * k; B.x += dx * k; B.y += dy * k; } }); });
    items.forEach(function (I) {
      var multi = I.ids.length > 1, s0 = byId[I.ids[0]], names = I.ids.map(function (id) { return planShort(byId[id]); });
      var g = mk("g", { class: multi ? "dot chip" : "dot", tabindex: "0", role: "button", "data-ids": I.ids.join(" "), "data-id": multi ? "" : s0.id,
        "aria-label": multi ? I.ids.length + " views here: " + names.join(", ") + ". Zoom in" : (s0.idx + 1) + ", " + label(s0) });
      mk("circle", { class: "hit", cx: I.x, cy: I.y, r: R }, g);
      mk("circle", { class: "v", cx: I.x, cy: I.y, r: multi ? px(13) : px(10) }, g);
      var t = mk("text", { x: I.x, y: I.y, "font-size": px(multi ? 11 : 10.5) }, g); t.textContent = multi ? "+" + I.ids.length : s0.idx + 1;
      var act = function () { if (multi) zoomPlan(I.ids); else go(s0.id); };
      g.addEventListener("click", act); g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
      if (I.ids.indexOf(cur) >= 0) { g.classList.add("cur"); g.setAttribute("aria-current", "true"); }
      I.ids.forEach(function (id) { PL.pos[id + "_draw"] = [I.x, I.y]; });
    });
    PL.items = items; if (!mini) placeLabels(svg, mk, items, vb, px);
    // chips list (room buttons) when zoomed
    var chips = $("planChips"); chips.textContent = ""; chips.classList.add("row"); chips.hidden = !planZoom;
    if (mini) fillStops(ids);
    if (planZoom) {
      var back = document.createElement("button"); back.type = "button"; back.className = "pill ghost"; back.setAttribute("aria-label", "Show whole plan"); back.innerHTML = '<span class="sw">Show </span>whole plan'; back.onclick = function () { planZoom = null; buildPlan(); $("plan").focus(); };
      chips.appendChild(back); chips.scrollLeft = 0;
      planZoom.ids.slice().sort(function (a, b) { return byId[a].idx - byId[b].idx; }).forEach(function (id) { var c = document.createElement("button"); c.type = "button"; c.className = "chipbtn" + (id === cur ? " cur" : ""); c.textContent = (byId[id].idx + 1) + " · " + planShort(byId[id]);
        if (id === cur) c.setAttribute("aria-current", "true"); c.onclick = function () { go(id); }; chips.appendChild(c); });
      revealCur(chips);  /* r12c: the current chip is scrolled into view when it is in the zoomed group */
    }
  }
  function zoomPlan(ids) {
    var xs = ids.map(function (id) { return PL.pos[id][0]; }), ys = ids.map(function (id) { return PL.pos[id][1]; });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    var F = PL.full, fw = F[2] - F[0], fh = F[3] - F[1], br = $("plan").getBoundingClientRect(), CW = br.width || 340, CH = br.height || 300;
    var md = Infinity; ids.forEach(function (a, k) { ids.slice(k + 1).forEach(function (b) { md = Math.min(md, Math.hypot(PL.pos[a][0] - PL.pos[b][0], PL.pos[a][1] - PL.pos[b][1])); }); });
    var P0 = Math.min(CW / fw, CH / fh), ppu = Math.max(1.6 * P0, Math.min(56 / Math.max(md, 0.05), 12 * P0));
    var k = Math.max(1, (x1 - x0 + 120 / ppu) * ppu / CW, (y1 - y0 + 120 / ppu) * ppu / CH); ppu /= k; ppu = Math.max(ppu, 1.25 * P0);
    var w = CW / ppu, h = CH / ppu;
    cx = w >= fw ? (F[0] + F[2]) / 2 : Math.min(Math.max(cx, F[0] + w / 2), F[2] - w / 2); cy = h >= fh ? (F[1] + F[3]) / 2 : Math.min(Math.max(cy, F[1] + h / 2), F[3] - h / 2);
    planZoom = { ids: ids, vb: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2] }; buildPlan();
    live("Zoomed in on " + ids.length + " views. Choose one below.");
    var first = $("planChips").querySelector(".chipbtn"); if (first) first.focus({ preventScroll: true });
  }
  /* Label placement: 16 directions x radii; reject collisions with targets, labels and the plan edge; leader line when moved. */
  function placeLabels(svg, mk, items, vb, px) {
    var FS = px(11), boxes = [], gl = mk("g", { class: "labels" }), R = px(23); PL.placed = [];
    var hit = function (b) {
      if (b[0] < vb[0] + px(2) || b[2] > vb[2] - px(2) || b[1] < vb[1] + px(2) || b[3] > vb[3] - px(2)) return true;
      if (items.some(function (d) { return d.x > b[0] - R && d.x < b[2] + R && d.y > b[1] - R && d.y < b[3] + R; })) return true;
      return boxes.some(function (o) { return !(b[2] < o[0] - px(3) || b[0] > o[2] + px(3) || b[3] < o[1] - px(3) || b[1] > o[3] + px(3)); });
    };
    PL.labels.forEach(function (L) {
      if (L.x < vb[0] || L.x > vb[2] || L.y < vb[1] || L.y > vb[3]) return;
      var w = L.text.length * FS * 0.56 + px(10), h = FS + px(7), best = null;
      for (var r = 0; r <= px(140) && !best; r += px(8)) for (var a = 0; a < 16; a++) {
        var ang = a * Math.PI / 8, cx = L.x + Math.cos(ang) * r, cy = L.y + Math.sin(ang) * r, b = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
        if (!hit(b)) { best = [cx, cy, b]; break; } if (r === 0) break; }
      if (!best) return; // never draw a colliding label
      boxes.push(best[2]);
      if (Math.hypot(best[0] - L.x, best[1] - L.y) > px(12)) { mk("line", { class: "leader", x1: L.x, y1: L.y, x2: best[0], y2: best[1], "stroke-width": px(1) }, gl); mk("circle", { class: "anchor", cx: L.x, cy: L.y, r: px(2) }, gl); }
      mk("rect", { class: "lblbg", x: best[2][0], y: best[2][1], width: w, height: h, rx: px(4), "stroke-width": px(.8) }, gl);
      var t = mk("text", { class: "room", x: best[0], y: best[1], "text-anchor": "middle", "dominant-baseline": "central", "font-size": FS }, gl); t.textContent = L.text;
      PL.placed.push(L.text);
    });
    svg.insertBefore(gl, svg.querySelector(".dot"));
  }
  function drawCone() {
    if (!viewer || !cone || $("p-plan").hidden || planMode !== "2d") return;
    var s = byId[cur], p = PL.pos[cur + "_draw"]; if (!p || !s.map) { cone.setAttribute("d", ""); return; }
    var y = viewer.getYaw() * Math.PI / 180, hf = viewer.getHfov() * Math.PI / 360, R = 40 / PL.ppu;
    var dir = function (a) { var x = Math.sin(a) * s.map.rx + Math.cos(a) * s.map.fx, z = Math.sin(a) * s.map.ry + Math.cos(a) * s.map.fy, n = Math.hypot(x, z) || 1; return [x / n, z / n]; };
    var a = dir(y - hf), c = dir(y + hf);
    cone.setAttribute("d", "M" + p[0] + "," + p[1] + "L" + (p[0] + a[0] * R) + "," + (p[1] + a[1] * R) + "A" + R + "," + R + " 0 0,1 " + (p[0] + c[0] * R) + "," + (p[1] + c[1] * R) + "Z");
  }
  addEventListener("resize", function () { clearTimeout(buildPlan.t); buildPlan.t = setTimeout(function () { if (!$("p-plan").hidden) buildPlan(); }, 150); });

  /* ---------- Optional 3D plan (lazy, offline: vendored three.js subset) ---------- */
  var planMode = "2d", m3 = null;
  function setPlanMode(m) {
    planMode = m; $("pm2d").setAttribute("aria-pressed", m === "2d"); $("pm3d").setAttribute("aria-pressed", m === "3d");
    $("plan").style.display = m === "2d" ? "" : "none"; $("plan3d").hidden = m !== "3d"; $("planNote").hidden = m !== "2d";
    if (m === "3d") { start3d(); if (!planZoom) zoomPlanList(); } else { buildPlan(); }
  }
  function zoomPlanList() { var chips = $("planChips"); chips.hidden = false; chips.textContent = ""; chips.classList.add("row");
    T.scenes.forEach(function (s) { var c = document.createElement("button"); c.type = "button"; c.className = "chipbtn" + (s.id === cur ? " cur" : ""); c.textContent = (s.idx + 1) + " · " + planShort(s); if (s.id === cur) c.setAttribute("aria-current", "true"); c.onclick = function () { go(s.id); }; chips.appendChild(c); }); centerCur(chips); }
  function start3d() {
    if (m3) { m3.mark(); return; }
    m3 = { mark: function () {} };
    var sc = document.createElement("script"); sc.src = "lib/three-map.js"; sc.onerror = function () { $("plan3dMsg").textContent = "3D plan unavailable on this device."; };
    sc.onload = function () { try { init3d(); } catch (e) { console.error(e); $("plan3dMsg").textContent = "3D plan unavailable on this device."; } }; document.head.appendChild(sc);
  }
  function init3d() {
    var X = window.THREE_MAP, cv = $("plan3dc"), wrap = $("plan3d");
    var r = new X.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    var scene = new X.Scene(), cam = new X.PerspectiveCamera(40, 1, 0.1, 400), fy = W.floor, ty = W.top;
    var lines = function (pts, color, op) { var g = new X.BufferGeometry(); g.setAttribute("position", new X.Float32BufferAttribute(pts, 3)); var m = new X.LineBasicMaterial({ color: color, transparent: op < 1, opacity: op }); var segs = [];
      for (var i = 0; i < pts.length; i += 6) { var gg = new X.BufferGeometry(); gg.setAttribute("position", new X.Float32BufferAttribute(pts.slice(i, i + 6), 3)); scene.add(new X.Line(gg, m)); } };
    var P = [];
    (W.walls || []).forEach(function (w) { var a = w.a, b = w.b; if (!w.solid) return;
      P.push(a[0], fy, a[1], b[0], fy, b[1], a[0], ty, a[1], b[0], ty, b[1], a[0], fy, a[1], a[0], ty, a[1], b[0], fy, b[1], b[0], ty, b[1]); });
    lines(P, 0x1d1d1f, 0.85);
    var Q = []; (W.walls || []).forEach(function (w) { if (!w.solid) Q.push(w.a[0], fy, w.a[1], w.b[0], fy, w.b[1]); }); lines(Q, 0x8e8e93, 0.8);
    var fl = new X.Mesh(new X.CircleGeometry(0.28, 24), new X.MeshBasicMaterial({ color: 0x0066cc })); fl.rotation.x = -Math.PI / 2; scene.add(fl);
    var dotMat = new X.MeshBasicMaterial({ color: 0x6e6e73 });
    Object.keys(W.stops).forEach(function (id) { var d = new X.Mesh(new X.CircleGeometry(0.12, 16), dotMat); d.rotation.x = -Math.PI / 2; d.position.set(W.stops[id][0], fy + 0.01, W.stops[id][2]); scene.add(d); });
    var cx = (W.bounds[0] + W.bounds[2]) / 2, cz = (W.bounds[1] + W.bounds[3]) / 2;
    var ctl = new X.OrbitControls(cam, cv); ctl.target.set(cx, fy, cz); ctl.enableDamping = !RM; ctl.minDistance = 6; ctl.maxDistance = 60; ctl.maxPolarAngle = Math.PI / 2.1;
    cam.position.set(cx + 4, fy + 22, cz + 20); ctl.update();
    var need = true; ctl.addEventListener("change", function () { need = true; });
    m3.mark = function () { var p = W.stops[cur]; if (p) fl.position.set(p[0], fy + 0.02, p[2]); need = true; };
    m3.mark();
    var size = function () { var w = wrap.clientWidth, h = wrap.clientHeight; if (!w) return; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); need = true; };
    new ResizeObserver(size).observe(wrap); size();
    cv.addEventListener("keydown", function (e) { var sp = new X.Spherical().setFromVector3(cam.position.clone().sub(ctl.target)), hit = true;
      if (e.key === "ArrowLeft") sp.theta -= 0.15; else if (e.key === "ArrowRight") sp.theta += 0.15; else if (e.key === "ArrowUp") sp.phi = Math.max(0.15, sp.phi - 0.12); else if (e.key === "ArrowDown") sp.phi = Math.min(1.45, sp.phi + 0.12);
      else if (e.key === "+" || e.key === "=") sp.radius = Math.max(6, sp.radius * 0.85); else if (e.key === "-") sp.radius = Math.min(60, sp.radius * 1.18); else hit = false;
      if (hit) { e.preventDefault(); cam.position.copy(new X.Vector3().setFromSpherical(sp).add(ctl.target)); ctl.update(); need = true; } });
    (function loop() { if (planMode === "3d" && !$("p-plan").hidden && !document.hidden) { if (ctl.enableDamping) ctl.update(); if (need) { r.render(scene, cam); need = ctl.enableDamping; } } requestAnimationFrame(loop); })();
    $("plan3dMsg").textContent = ""; wrap.dataset.ready = "1";
  }
  $("pm2d").onclick = function () { setPlanMode("2d"); }; $("pm3d").onclick = function () { setPlanMode("3d"); };

  /* ---------- Sheet ---------- */
  var titles = { stops: "Rooms", plan: "Floor plan", facts: "Property facts", photos: "Photos", room: "About this space" }, openPanel = null, lastTab = null;
  var isPhone = function () { return innerWidth < 768; };
  function showPanel(name, focus) {
    var prevPanel = openPanel;
    openPanel = name; $("sheet").hidden = false; document.body.classList.add("sheet-open"); document.body.classList.toggle("plan-open", name === "plan");
    if (prevPanel !== name) setFull(name === "plan");
    $("sheetTitle").textContent = titles[name];
    ["stops", "plan", "facts", "photos", "room"].forEach(function (n) { $("p-" + n).hidden = n !== name; });
    if (prevPanel !== name) document.querySelector("#sheet .sheetbody").scrollTop = 0; /* a new panel always starts at its top, so the 2D / 3D plan / 3D model controls are never scrolled out of view */
    $("btnRoom").setAttribute("aria-expanded", name === "room" ? "true" : "false");
    document.querySelectorAll(".tab").forEach(function (t) { t.setAttribute("aria-expanded", t.dataset.panel === name ? "true" : "false"); });
    if (name === "facts") loadFacts(); if (name === "plan") setPlanMode(planMode); if (name === "room") renderCard();
    applyModal();
    if (focus) $("sheetTitle").setAttribute("tabindex", "-1"), $("sheetTitle").focus();
  }
  function closeSheet() { openPanel = null; $("sheet").hidden = true; document.body.classList.remove("sheet-open", "plan-open"); setFull(false); document.querySelectorAll(".tab").forEach(function (t) { t.setAttribute("aria-expanded", "false"); }); applyModal(); if (lastTab) lastTab.focus(); }
  document.querySelectorAll(".tab").forEach(function (t) { t.onclick = function () { lastTab = t; if (openPanel === t.dataset.panel) closeSheet(); else { var sw = !!openPanel; if (measuring) setMeasure(false); showPanel(t.dataset.panel, !sw); } };  /* r12b: with a sheet open, a tab switches straight to its sheet and keeps focus on the tab */ });
  $("sheetClose").onclick = closeSheet;
  /* Phone bottom sheet: a grabber, a half-height rest and a full height (the plan opens full); drag the grabber or header to resize, drag down to close.
     The grabber is a real button, so keyboard and screen-reader users toggle half / full without dragging; Esc and the close button still close. */
  function sheetMode() { return isPhone() && !SHORTQ.matches; }
  function setFull(on) { $("sheet").classList.toggle("full", !!on); $("sheetGrab").setAttribute("aria-label", on ? "Make panel smaller" : "Make panel larger"); }
  var sdrag = null;
  $("sheetGrab").onclick = function () { if (sdrag && sdrag.moved) return; setFull(!$("sheet").classList.contains("full")); };
  $("sheet").addEventListener("pointerdown", function (e) {
    if (!sheetMode() || !e.target.closest(".sheethead, .grabber") || e.target.closest("#sheetClose")) return;
    sdrag = { y: e.clientY, h: $("sheet").getBoundingClientRect().height, moved: false, full: $("sheet").classList.contains("full") }; $("sheet").classList.add("dragging"); try { $("sheet").setPointerCapture(e.pointerId); } catch (x) {}
  });
  $("sheet").addEventListener("pointermove", function (e) { if (!sdrag) return; var dy = e.clientY - sdrag.y; if (Math.abs(dy) > 6) sdrag.moved = true; if (sdrag.moved) $("sheet").style.height = Math.max(96, sdrag.h - dy) + "px"; });
  function endDrag() { if (!sdrag) return; var h = $("sheet").getBoundingClientRect().height, d = sdrag; $("sheet").style.height = ""; $("sheet").classList.remove("dragging");
    /* r12b: one rule at every width: a drag of more than 10% of the screen (at least 48 px) moves one step (full -> half -> closed, or half -> full); less snaps back */
    if (d.moved) { var dy = d.h - h, TH = Math.max(48, innerHeight * 0.1);
      if (dy > TH) { if (d.full && h >= innerHeight * 0.28) setFull(false); else closeSheet(); }
      else if (dy < -TH) setFull(true); else setFull(d.full); } setTimeout(function () { sdrag = null; }, 0); }
  $("sheet").addEventListener("pointerup", endDrag); $("sheet").addEventListener("pointercancel", endDrag);
  if (window.ResizeObserver) { var roT = 0; var roW = 0, roH = 0; new ResizeObserver(function (en) { var r = en[0].contentRect; if (Math.abs(r.width - roW) < 1 && Math.abs(r.height - roH) < 1) return; roW = r.width; roH = r.height;
    if (!$("p-plan").hidden && planMode === "2d") { clearTimeout(roT); roT = setTimeout(function () {
      /* rebuilding the plan re-creates its buttons, so keep keyboard focus on the same control */
      var Q = "#p-plan button, #p-plan [tabindex]", all = [].slice.call(document.querySelectorAll(Q)), i = all.indexOf(document.activeElement), lab = i >= 0 ? (document.activeElement.getAttribute("aria-label") || document.activeElement.textContent) : null;
      buildPlan();
      if (i >= 0) { var now = [].slice.call(document.querySelectorAll(Q)), m = now.filter(function (e) { return (e.getAttribute("aria-label") || e.textContent) === lab; })[0] || now[i]; if (m) m.focus({ preventScroll: true }); }
    }, 60); } }).observe($("plan")); }
  /* Phone-width sheets cover the screen, so they behave as modal dialogs: everything behind is inert, Tab loops inside the
     sheet, and Esc closes it and returns focus to the control that opened it. At 768px and wider the panel is a side panel
     next to the tour (the Plan panel is open on load), so it stays non-modal there. */
  var BG_SEL = ["#stage", "header.top", "#measureBar", "#strip"];  /* r12b: the tab bar stays live so a tab switches sheets */
  function applyModal() {
    var on = !!openPanel && isPhone();
    BG_SEL.forEach(function (q) { var e = document.querySelector(q); if (e) { if (on) e.setAttribute("inert", ""); else e.removeAttribute("inert"); } });
    $("sheet").setAttribute("aria-modal", "false");  /* r12b: the tab bar stays usable next to the sheet, so the sheet is not modal; the tour behind is still inert */
  }
  addEventListener("resize", applyModal);
  function sheetFocusables() {
    return Array.prototype.slice.call($("sheet").querySelectorAll('button, [href], input, select, textarea, summary, canvas[tabindex], [tabindex]:not([tabindex="-1"])')).filter(function (el) {
      return !el.disabled && !el.closest("[hidden]") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
    });
  }
  $("tabbar").addEventListener("keydown", function (e) {  /* r12b: Tab from the tab bar loops back into the open phone sheet; Esc closes it */
    if (!(openPanel && isPhone())) return;
    if (e.key === "Escape") { e.preventDefault(); closeSheet(); return; }
    if (e.key !== "Tab") return;
    var tabs = [].slice.call(document.querySelectorAll("#tabbar .tab")).filter(function (b) { return b.getClientRects().length > 0; }), i = tabs.indexOf(document.activeElement), sf = sheetFocusables();
    if (!e.shiftKey && i === tabs.length - 1 && sf.length) { e.preventDefault(); sf[0].focus(); }
    else if (e.shiftKey && i === 0 && sf.length) { e.preventDefault(); sf[sf.length - 1].focus(); }
  });
  $("sheet").addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !e.defaultPrevented && !e.target.closest("dialog")) { e.preventDefault(); e.stopPropagation(); closeSheet(); return; }
    if (e.key !== "Tab" || !(openPanel && isPhone())) return;
    var list = sheetFocusables().concat([].slice.call(document.querySelectorAll("#tabbar .tab")).filter(function (b) { return b.getClientRects().length > 0 && getComputedStyle(b).visibility !== "hidden"; })); if (!list.length) return;
    var i = list.indexOf(document.activeElement), first = list[0], last = list[list.length - 1];
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (i === list.length - 1 || i < 0)) { e.preventDefault(); first.focus(); }
  });

  /* ---------- Lightbox ---------- */
  var lbIdx = 0, lbFrom = null;
  function setLb(i) { lbIdx = (i + N) % N; var s = T.scenes[lbIdx]; $("lbImg").src = "gallery/" + s.id + ".webp"; $("lbImg").alt = "Photo at " + label(s); $("lbCap").textContent = label(s); }
  function openLightbox(i, from) { lbFrom = from; setLb(i); $("lightbox").showModal(); }
  $("lbPrev").onclick = function () { setLb(lbIdx - 1); }; $("lbNext").onclick = function () { setLb(lbIdx + 1); };
  $("lbClose").onclick = function () { $("lightbox").close(); };
  $("lbGo").onclick = function () { $("lightbox").close(); go(T.scenes[lbIdx].id); if (isPhone()) closeSheet(); $("pano").focus(); };
  $("lightbox").addEventListener("close", function () { var t = lbFrom; lbFrom = null; if (t && document.contains(t) && !$("sheet").hidden) t.focus(); });
  (function () { var x0 = null, y0 = 0, im = $("lbImg");
    im.addEventListener("touchstart", function (e) { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
    im.addEventListener("touchend", function (e) { if (x0 == null) return; var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) setLb(lbIdx + (dx < 0 ? 1 : -1)); }, { passive: true }); })();
  $("lightbox").addEventListener("keydown", function (e) { if (e.key === "ArrowLeft") setLb(lbIdx - 1); else if (e.key === "ArrowRight") setLb(lbIdx + 1);
    else if (e.key === "Tab") { // keep focus inside the dialog: Close, Previous, Next, Open in 360°
      var f = [].slice.call($("lightbox").querySelectorAll("button")).filter(function (b) { return !b.disabled && b.offsetParent !== null; }); if (!f.length) return;
      var a = f.indexOf(document.activeElement); if (e.shiftKey && a <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (a === f.length - 1 || a < 0)) { e.preventDefault(); f[0].focus(); } } });

  /* ---------- Request info (off by default; no network) ----------
     The button, the form markup and the form logic live in request-form.js. This file requests it only when
     window.TOUR_FEATURES.requestForm is true, so with the default (false) it is never fetched and nothing of it is in the page. */
  var requestLoading = null;
  function loadRequestForm() {
    if (!requestOn) return Promise.reject(new Error("request form is off"));
    return requestLoading || (requestLoading = new Promise(function (res, rej) {
      var sc = document.createElement("script"); sc.src = "request-form.js";
      sc.onload = function () { var api = window.TourRequestForm; if (api) { api.init($); res(api); } else rej(new Error("request form missing")); };
      sc.onerror = function () { rej(new Error("request form failed to load")); };
      document.head.appendChild(sc); }));
  }
  function openRequest(msg) { loadRequestForm().then(function (api) { api.open(msg); }, function () { toast("The request form isn't available right now."); }); }
  if (requestOn) loadRequestForm().catch(function () {});
  $("btnRoom").onclick = function () { lastTab = $("btnRoom"); if (openPanel === "room") closeSheet(); else { if (measuring) setMeasure(false); showPanel("room", true); } };

  /* ---------- Share ---------- */
  /* ⋯ menu: Measure and Full screen. Esc or a tap outside closes it and focus returns to the ⋯ button. */
  function setMore(open, focusBtn) { $("moreMenu").hidden = !open; $("btnMore").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) { var f = [].slice.call($("moreMenu").querySelectorAll("button:not([disabled])")).filter(function (b) { return b.getClientRects().length > 0; })[0]; if (f) f.focus(); } else if (focusBtn) $("btnMore").focus(); }
  $("btnMore").onclick = function () { setMore($("moreMenu").hidden); };
  $("moreMenu").addEventListener("keydown", function (e) {
    var items = [].slice.call($("moreMenu").querySelectorAll("button:not([disabled])")).filter(function (b) { return b.getClientRects().length > 0; }), i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setMore(false, true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus(); }
  });
  document.addEventListener("pointerdown", function (e) { if (!$("moreMenu").hidden && !e.target.closest(".more")) setMore(false); }, true);
  $("moreMenu").addEventListener("focusout", function (e) { if (!e.relatedTarget || !e.relatedTarget.closest(".more")) setMore(false); });
  if (/^(tel:|mailto:|https:\/\/)/.test(TOUR_CONFIG.contact || "")) { $("btnContact").href = TOUR_CONFIG.contact; $("btnContact").hidden = false; document.body.classList.add("has-contact"); }
  /* First-run hint, shown once (remembered in localStorage) and gone on the first touch, click, key or scroll. */
  (function () { var hk = "z6.hint.v1", seen = false; try { seen = localStorage.getItem(hk) === "1"; } catch (x) {} if (seen) return; $("hint").hidden = false;
    var EVH = ["pointerdown", "keydown", "wheel", "touchstart"];
    var done = function () { $("hint").hidden = true; try { localStorage.setItem(hk, "1"); } catch (x) {} EVH.forEach(function (ev) { removeEventListener(ev, done, true); }); };
    EVH.forEach(function (ev) { addEventListener(ev, done, { capture: true, passive: true }); }); })();
  $("btnShare").onclick = function () {
    var u = shareUrl(), s = byId[cur];
    if (navigator.share && matchMedia("(pointer:coarse)").matches) { navigator.share({ title: T.title, text: label(s) + " · " + T.title, url: u }).catch(function () {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast("Link to this view copied"); }, function () { prompt("Copy this link:", u); });
  };
  $("btnShareMi").onclick = function () { setMore(false, true); $("btnShare").onclick(); };  /* r12b: Share sits in the ⋯ menu below 360 px when Contact takes its place */
  var toggleFs = function () { setMore(false); var d = document; if (d.fullscreenElement) d.exitFullscreen(); else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(function () {}); };
  $("btnFs").onclick = toggleFs; $("btnFsTop").onclick = toggleFs;
  if (!document.documentElement.requestFullscreen) document.body.classList.add("no-fs");  /* browsers without full screen (iPhone Safari) never show the button */
  document.addEventListener("fullscreenchange", function () { var l = document.fullscreenElement ? "Exit full screen" : "Full screen"; $("btnFs").setAttribute("aria-label", l); $("btnFsTop").setAttribute("aria-label", l); $("btnFsTop").setAttribute("aria-pressed", document.fullscreenElement ? "true" : "false"); });

  /* ---------- Measure tool ---------- */
  var measuring = false, pts = [];
  function setMeasure(on) {
    if (SC) { $("mCeil").textContent = "Ceiling height: " + fmtLen(SC.ceiling_m); document.querySelector("#mTitle .badge").textContent = SC.measured ? "Measured" : "Approximate"; }
    measuring = on; $("btnMeasure").setAttribute("aria-pressed", on ? "true" : "false"); $("btnMeasureTop").setAttribute("aria-pressed", on ? "true" : "false");
    $("measureBar").hidden = !on; $("crosshair").hidden = !on; document.body.classList.toggle("measuring", on); document.body.classList.toggle("measure-open", on);
    $("measureBar").classList.remove("has-result");
    if (on) { if (openPanel && isPhone()) closeSheet(); $("mTitle").setAttribute("tabindex", "-1"); $("mTitle").focus(); } else clearMeasure();
    drawMeasure(); mFade();
  }
  function clearMeasure() { pts = []; $("mResult").textContent = ""; $("measureBar").classList.remove("has-result"); drawMeasure(); mFade(); }
  /* r12b: once a result shows, it replaces the one-line instruction, so the result, ceiling and "confirm on site" lines all fit without scrolling */
  function mShown() { $("measureBar").classList.toggle("has-result", !!$("mResult").textContent); mFade(); }
  /* r12b: scroll-edge fade in the Measure text, so no half-cut line sits against the pinned buttons */
  function mFade() { var b = document.querySelector("#measureBar .mbody"); if (!b) return; var sc = b.scrollHeight > b.clientHeight + 1, mb = b.scrollTop + b.clientHeight < b.scrollHeight - 2, mt = b.scrollTop > 2;
    b.classList.toggle("fade-b", sc && mb); b.classList.toggle("fade-t", sc && mt);
    $("measureBar").classList.toggle("more-b", sc && mb); $("measureBar").classList.toggle("more-t", sc && mt); mQueue(); }
  /* r12c: while the text moves it fades at both edges; at rest, any line cut by an edge is hidden whole (never half a line), and a soft shadow shows there is more */
  var mQ = 0, mScT = 0;
  function mQueue() { cancelAnimationFrame(mQ); mQ = requestAnimationFrame(function () { mQ = requestAnimationFrame(mSettle); }); }
  function mSettle() { var b = document.querySelector("#measureBar .mbody"); if (!b || !b.clientHeight) return; b.classList.remove("moving");
    var cT = 0, cB = 0, H = b.clientHeight, top = b.getBoundingClientRect().top;
    if (b.scrollHeight > H + 1) { var rg = document.createRange(), w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), n;
      while ((n = w.nextNode())) { if (!n.nodeValue.trim()) continue; var pe = n.parentElement; if (!pe || pe.closest("[hidden]") || getComputedStyle(pe).display === "none") continue;
        rg.selectNodeContents(n); var rs = rg.getClientRects();
        for (var i = 0; i < rs.length; i++) { var r = rs[i]; if (r.height < 1) continue; var t = r.top - top, bo = r.bottom - top;
          if (t < -0.5 && bo > 0.5) cT = Math.max(cT, bo + 3);
          if (bo > H + 0.5 && t < H - 0.5) cB = Math.max(cB, H - t + 3); } } }
    b.style.setProperty("--cT", Math.round(cT) + "px"); b.style.setProperty("--cB", Math.round(cB) + "px"); }
  document.querySelector("#measureBar .mbody").addEventListener("scroll", function () { var b = document.querySelector("#measureBar .mbody"); b.classList.add("moving"); mFade(); clearTimeout(mScT); mScT = setTimeout(mSettle, 140); }, { passive: true }); addEventListener("resize", mFade);
  window.addEventListener("orientationchange", mFade);
  function measureTrigger() { var t = $("btnMeasureTop"); return t.getClientRects().length ? t : $("btnMore"); }

  function addPoint(pitch, yaw) {
    var h = camHeight(cur); if (!h) return;
    if (pts.length === 1 && pitch > 4) { var d0 = Math.hypot(pts[0].x, pts[0].z), hv = h + d0 * Math.tan(pitch * Math.PI / 180);
      pts.push({ pitch: pitch, yaw: pts[0].yaw, up: true }); $("mResult").textContent = "Height " + fmtLen(hv); $("mResult").dataset.m = hv.toFixed(3); mShown(); drawMeasure(); return; }
    if (pitch > -4) { $("mResult").textContent = "Pick a point on the floor"; mShown(); return; }
    var d = h / Math.tan(-pitch * Math.PI / 180); if (d > 25) { $("mResult").textContent = "Too far away to measure"; mShown(); return; }
    if (pts.length >= 2) pts = [];
    pts.push({ pitch: pitch, yaw: yaw, x: d * Math.sin(yaw * Math.PI / 180), z: d * Math.cos(yaw * Math.PI / 180) });
    if (pts.length === 2) { var m = Math.hypot(pts[0].x - pts[1].x, pts[0].z - pts[1].z); $("mResult").textContent = fmtLen(m); $("mResult").dataset.m = m.toFixed(3); }
    else $("mResult").textContent = "Point 1 set. Add a second point.";
    mShown(); drawMeasure();
  }
  window.tourMeasure = { add: addPoint, height: camHeight, points: function () { return pts; } };
  $("btnMeasure").onclick = function () { setMore(false); setMeasure(!measuring); };
  $("btnMeasureTop").onclick = function () { setMore(false); setMeasure(!measuring); if (!measuring) $("btnMeasureTop").focus(); };
  $("mClose").onclick = function () { setMeasure(false); measureTrigger().focus(); };
  $("mHelpBtn").onclick = function () { var o = $("mMore").hidden; $("mMore").hidden = !o; $("mHelpBtn").setAttribute("aria-expanded", o ? "true" : "false"); $("measureBar").classList.toggle("help-open", o); mFade(); };
  $("mClear").onclick = clearMeasure;
  $("mAdd").onclick = function () { if (viewer) addPoint(viewer.getPitch(), viewer.getYaw()); };
  var down = null;
  $("pano").addEventListener("pointerdown", function (e) { down = [e.clientX, e.clientY, Date.now()]; }, true);
  $("pano").addEventListener("pointerup", function (e) {
    if (!measuring || !down || !viewer) return; var mv = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
    if (mv < 8 && Date.now() - down[2] < 600 && !e.target.closest(".hs")) { var c = viewer.mouseEventToCoords(e); addPoint(c[0], c[1]); }
  }, true);
  function project(p, w, h) {
    var Y = viewer.getYaw() * Math.PI / 180, P = viewer.getPitch() * Math.PI / 180, f = (w / 2) / Math.tan(viewer.getHfov() * Math.PI / 360);
    var pp = p.pitch * Math.PI / 180, yy = p.yaw * Math.PI / 180 - Y;
    var x = Math.cos(pp) * Math.sin(yy), y = Math.sin(pp), z = Math.cos(pp) * Math.cos(yy);
    var z2 = z * Math.cos(P) + y * Math.sin(P), y2 = y * Math.cos(P) - z * Math.sin(P);
    if (z2 <= 0.05) return null; return [w / 2 + x / z2 * f, h / 2 - y2 / z2 * f];
  }
  function drawMeasure() {
    var svg = $("mlayer"); if (!viewer || !pts.length) { svg.innerHTML = ""; return; }
    var w = svg.clientWidth, h = svg.clientHeight, s = pts.map(function (p) { return project(p, w, h); }), o = "";
    if (s.length === 2 && s[0] && s[1]) o += '<line x1="' + s[0][0] + '" y1="' + s[0][1] + '" x2="' + s[1][0] + '" y2="' + s[1][1] + '"/>';
    s.forEach(function (q) { if (q) o += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="8"/>'; });
    if (s.length === 2 && s[0] && s[1]) {
      var t = $("mResult").textContent.replace(/^Height /, "").replace(/ (±d+%)| · Measured/, "");
      o += '<g class="lbl"><rect x="0" y="0" width="10" height="28" rx="14"/><text x="0" y="19" text-anchor="middle">' + t + "</text></g>";
    }
    svg.innerHTML = o;
    if (s.length === 2 && s[0] && s[1]) placeLabel(svg, s[0], s[1], w, h);
  }
  /* Round 3: put the distance pill beside the line (perpendicular), never on the point markers, and keep it on screen. */
  var PILL_CLR = 12;
  function placeLabel(svg, a, b, w, h) {
    var g = svg.querySelector(".lbl"); if (!g) return;
    var rect = g.querySelector("rect"), tx = g.querySelector("text");
    var tw = tx.getComputedTextLength() || 90, pw = Math.ceil(tw + 24), ph = 28, R = 8 + 1.5, gap = 8, m = 6;
    rect.setAttribute("width", pw); tx.setAttribute("x", pw / 2);
    var sr = svg.getBoundingClientRect();
    var obs = [".top", "#measureBar", "#tabbar", "#strip", "#sheet"].map(function (q) { return document.querySelector(q); })
      .filter(function (e) { return e && !e.hidden && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden"; })
      .map(function (e) { var r = e.getBoundingClientRect(); return [r.left - sr.left - 4, r.top - sr.top - 4, r.right - sr.left + 4, r.bottom - sr.top + 4]; })
      .filter(function (r) { return r[2] > r[0] && r[3] > r[1]; });
    if (!$("crosshair").hidden) { var ch = $("crosshair").getBoundingClientRect(); obs.push([ch.left - sr.left - PILL_CLR, ch.top - sr.top - PILL_CLR, ch.right - sr.left + PILL_CLR, ch.bottom - sr.top + PILL_CLR]); }  /* r12b: and from the aim ring */
    document.querySelectorAll("#pano .hs:not(.hs-off):not(.hs-cut)").forEach(function (el) { if (getComputedStyle(el).visibility === "hidden") return;
      [el.querySelector(".ring"), el.querySelector(".lbl")].forEach(function (q) { if (!q) return; var cs = getComputedStyle(q); if (cs.display === "none" || cs.visibility === "hidden") return; var r = q.getBoundingClientRect(); if (!r.width) return;
        obs.push([r.left - sr.left - PILL_CLR, r.top - sr.top - PILL_CLR, r.right - sr.left + PILL_CLR, r.bottom - sr.top + PILL_CLR]); }); });  /* r12c: at least 12 px (10 required) from arrow rings, their name labels and the aim ring */
    function hitsUI(x, y) { return obs.some(function (r) { return x < r[2] && x + pw > r[0] && y < r[3] && y + ph > r[1]; }); }
    var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    var nx = -dy / L, ny = dx / L, ux = dx / L, uy = dy / L;
    var marks = [a, b];
    function hitsMarker(x, y) {
      return marks.some(function (q) {
        var cx = Math.max(x, Math.min(q[0], x + pw)), cy = Math.max(y, Math.min(q[1], y + ph));
        return Math.hypot(q[0] - cx, q[1] - cy) < R + gap;
      });
    }
    function onScreen(x, y) { return x >= m && y >= m && x + pw <= w - m && y + ph <= h - m; }
    function clampBox(x, y) { return [Math.max(m, Math.min(x, w - m - pw)), Math.max(m, Math.min(y, h - m - ph))]; }
    var cands = [], first = ny * (ny <= 0 ? 1 : -1) <= 0 ? 1 : -1; // side whose normal points upward first
    if (ny > 0) first = -1; else first = 1;
    [0, 16, 32, 48, 72, 96, 128].forEach(function (along) {
      [20, 32, 46, 62, 84].forEach(function (off) {
        [first, -first].forEach(function (sd) { [1, -1].forEach(function (al) {
          if (along === 0 && al === -1) return;
          var ext = Math.abs(nx) * pw / 2 + Math.abs(ny) * ph / 2;
          var cx = mx + nx * sd * (off + ext) + ux * al * along, cy = my + ny * sd * (off + ext) + uy * al * along;
          cands.push([cx - pw / 2, cy - ph / 2]);
        }); });
      });
    });
    // anchors near each marker (above / beside), useful when the midpoint is hidden behind a panel
    marks.forEach(function (q) {
      [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]].forEach(function (d) {
        cands.push([q[0] + d[0] * (pw / 2 + R + gap + 6) - pw / 2, q[1] + d[1] * (ph / 2 + R + gap + 6) - ph / 2]);
      });
    });
    var pick = null, i;
    for (i = 0; i < cands.length && !pick; i++) { var c = cands[i]; if (onScreen(c[0], c[1]) && !hitsMarker(c[0], c[1]) && !hitsUI(c[0], c[1])) pick = c; }
    if (!pick) for (i = 0; i < cands.length && !pick; i++) { var c2 = clampBox(cands[i][0], cands[i][1]); if (!hitsMarker(c2[0], c2[1]) && !hitsUI(c2[0], c2[1])) pick = c2; }
    if (!pick) { // last resort: scan the visible area for any free spot nearest the midpoint
      var best = 1e9;
      for (var yy = m; yy + ph <= h - m; yy += 8) for (var xx = m; xx + pw <= w - m; xx += 8)
        if (!hitsMarker(xx, yy) && !hitsUI(xx, yy)) { var dd = Math.hypot(xx + pw / 2 - mx, yy + ph / 2 - my); if (dd < best) { best = dd; pick = [xx, yy]; } }
    }
    if (!pick) pick = clampBox(cands[0][0], cands[0][1]);
    g.setAttribute("transform", "translate(" + pick[0].toFixed(1) + " " + pick[1].toFixed(1) + ")");
  }
  /* Hotspot arrows that land on top of each other in the current view are nudged apart with a small margin offset (--hx/--hy in tour.css),
     so every arrow keeps its own full 44x44 tap target and no two overlap. Un-nudged positions are recovered each frame by subtracting the current offset. */
  var HS_SEP = 20;    /* minimum clear gap (px) between two arrow targets after nudging; at least 8 px is required */
  var HS_NEAR = 150;  /* arrows closer than this (centre to centre) show their destination label */
  var HS_CLEAR = 8;   /* minimum clearance (px) between a label pill and any other ring, pill or control */
  var HS_EDGE = 4;    /* minimum distance (px) from the screen edges */
  /* full visible ring box of an arrow at its current nudged position (the ring is not centred on the 44 px target) */
  /* the 1 or 2 arrows nearest the middle of the screen always show their room name */
  function hsNearest(V) { var cx = innerWidth / 2, cy = innerHeight / 2;
    V.filter(function (p) { var x = p.x + p.ox, y = p.y + p.oy; return x > 0 && x < innerWidth && y > 0 && y < innerHeight; })
      .sort(function (a, b) { return Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy); }).slice(0, 2).forEach(function (p) { p.near = true; }); }
  function hsRing(p) {
    var cx = p.x + p.ox + (p.rdx || 0), cy = p.y + p.oy + (p.rdy || 0);
    return { l: cx - p.rw / 2, t: cy - p.rh / 2, r: cx + p.rw / 2, b: cy + p.rh / 2 };
  }
  function hsBox(p) { var cx = p.x + p.ox, cy = p.y + p.oy; return { l: cx - p.w / 2, t: cy - p.h / 2, r: cx + p.w / 2, b: cy + p.h / 2 }; }
  function hsNoGo() {
    /* fixed controls as no-go zones: the header cards, the measure bar, the "N of 20" pill, the tab bar and an open side/phone sheet.
       Their real boxes already include the safe-area insets (they are positioned with env(safe-area-inset-*)). */
    var out = [];
    ["header.top", "#moreMenu", "#measureBar", "#strip", "#tabbar", "#sheet"].forEach(function (q) {
      var e = document.querySelector(q); if (!e || e.hidden) return;
      var cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden") return;
      var r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
      out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    });
    return out;
  }
  function hsHit(a, b, m) { m = m || 0; return a.l < b.r + m && a.r > b.l - m && a.t < b.b + m && a.b > b.t - m; }
  function spreadHotspots() {
    var els = Array.prototype.slice.call(document.querySelectorAll("#pano .hs")), P = [];
    /* Pannellum parks arrows that are behind the camera at the top-left corner (hidden); take those out of layout so they never sit under a visible arrow. */
    els.forEach(function (el) { var hid = getComputedStyle(el).visibility === "hidden"; if (el.classList.contains("hs-off") !== hid) el.classList.toggle("hs-off", hid); });
    els.forEach(function (el) {
      if (el.classList.contains("hs-off")) { el.style.removeProperty("--hx"); el.style.removeProperty("--hy"); if (el.classList.contains("hs-near")) el.classList.remove("hs-near"); return; }
      var r = el.getBoundingClientRect(), cx = parseFloat(el.style.getPropertyValue("--hx")) || 0, cy = parseFloat(el.style.getPropertyValue("--hy")) || 0;
      var g = el.querySelector(".ring"), gr = g ? g.getBoundingClientRect() : r;
      var lb = el.querySelector(".lbl");
      if (r.width) P.push({ el: el, x: r.left + r.width / 2 - cx, y: r.top + r.height / 2 - cy, w: r.width, h: r.height,
        rw: Math.max(gr.width, r.width), rh: Math.max(gr.height, r.height),
        rdx: gr.width ? (gr.left + gr.right) / 2 - (r.left + r.width / 2) : 0, rdy: gr.height ? (gr.top + gr.bottom) / 2 - (r.top + r.height / 2) : 0, lw: lb ? lb.offsetWidth : 0, lh: lb ? lb.offsetHeight : 0,
        yaw: parseFloat(el.getAttribute("data-yaw")) || 0, ox: 0, oy: 0 });
    });
    var nog = hsNoGo(), sep = HS_SEP;
    for (var round = 0; round < 5; round++) {
      P.forEach(function (p) { p.ox = 0; p.oy = 0; });
      hsSeparate(P, sep);
      hsAvoidUi(P, nog);
      hsSeparate(P, sep);
      hsAvoidUi(P, nog);
      var res = hsLayoutLabels(P, nog);
      if (!res.bad) break;
      sep += 14;   /* a label still cannot fit: push the arrows further apart and try again */
    }
    P.forEach(function (p) { // an arrow that still sits under the tab bar, a sheet or another control, or is cut by the screen edge, is hidden rather than half-tappable
      var bx = hsRing(p), cx = (bx.l + bx.r) / 2, cy = (bx.t + bx.b) / 2, inside = cx > 0 && cx < innerWidth && cy > 0 && cy < innerHeight;
      var cut = inside && (nog.some(function (z) { return hsHit(bx, z, 0); }) || bx.l < 0 || bx.t < 0 || bx.r > innerWidth || bx.b > innerHeight);
      if (p.el.classList.contains("hs-cut") !== cut) p.el.classList.toggle("hs-cut", cut);
    });
    P.forEach(function (p) {
      var hx = Math.round(p.ox) + "px", hy = Math.round(p.oy) + "px", st = p.el.style;
      if (st.getPropertyValue("--hx") !== hx) st.setProperty("--hx", hx);
      if (st.getPropertyValue("--hy") !== hy) st.setProperty("--hy", hy);
    });
  }
  function hsSeparate(P, sep) {
    for (var it = 0; it < 8; it++) {
      var moved = false;
      for (var i = 0; i < P.length; i++) for (var j = i + 1; j < P.length; j++) {
        var a = P[i], b = P[j], SX = Math.max(a.w, b.w) + sep, SY = Math.max(a.h, b.h) + sep;
        var dx = (b.x + b.ox) - (a.x + a.ox), dy = (b.y + b.oy) - (a.y + a.oy);
        if (Math.abs(dx) >= SX || Math.abs(dy) >= SY) continue;
        var nx = SX - Math.abs(dx), ny = SY - Math.abs(dy);
        if (nx <= ny) { var sx = Math.abs(dx) > 0.5 ? Math.sign(dx) : (b.yaw >= a.yaw ? 1 : -1); a.ox -= sx * nx / 2; b.ox += sx * nx / 2; }
        else { var sy = Math.abs(dy) > 0.5 ? Math.sign(dy) : 1; a.oy -= sy * ny / 2; b.oy += sy * ny / 2; }
        moved = true;
      }
      if (!moved) break;
    }
  }
  /* Keep every visible arrow (and the label pill it may show) clear of the fixed controls and of the screen edges.
     Candidates move it up, down, left or right by the smallest distance that clears; the one that moves it least wins, so it stays near its true direction. */
  function hsAvoidUi(P, nog) {
    var vw = innerWidth, vh = innerHeight, M = HS_CLEAR;
    var V = P.filter(function (p) { var cx = p.x + p.ox, cy = p.y + p.oy; return cx > -p.rw && cx < vw + p.rw && cy > -p.rh && cy < vh + p.rh; });
    V.forEach(function (p) { p.near = V.some(function (q) { return q !== p && (Math.hypot((q.x + q.ox) - (p.x + p.ox), (q.y + q.oy) - (p.y + p.oy)) < HS_NEAR || Math.hypot(q.x - p.x, q.y - p.y) < HS_NEAR); }); });
    hsNearest(V);
    for (var pass = 0; pass < 4; pass++) {
      var movedAny = false;
      V.forEach(function (p) {
        var cx = p.x + p.ox, cy = p.y + p.oy;
          /* core box: the ring plus, for labelled arrows, room for the pill above/below is not required, only the ring; pills pick their own side */
        var box = hsRing(p);
        var zones = nog;
        function edgeBad(bx) { return bx.l < HS_EDGE || bx.r > vw - HS_EDGE || bx.t < HS_EDGE || bx.b > vh - HS_EDGE; }
        var bad = zones.filter(function (z) { return hsHit(box, z, M); });
        var edge = edgeBad(box);
        if (!bad.length && !edge) return;
        var cands = [];
        if (edge) {
          cands.push({ dx: 0, dy: HS_EDGE - box.t }); cands.push({ dx: 0, dy: (vh - HS_EDGE) - box.b });
          cands.push({ dx: HS_EDGE - box.l, dy: 0 }); cands.push({ dx: (vw - HS_EDGE) - box.r, dy: 0 });
        }
        bad.forEach(function (z) {
          cands.push({ dx: 0, dy: (z.t - M) - box.b });          /* up */
          cands.push({ dx: 0, dy: (z.b + M) - box.t });          /* down */
          cands.push({ dx: (z.l - M) - box.r, dy: 0 });          /* left */
          cands.push({ dx: (z.r + M) - box.l, dy: 0 });          /* right */
        });
        var best = null;
        cands.forEach(function (c) {
          var nb = { l: box.l + c.dx, t: box.t + c.dy, r: box.r + c.dx, b: box.b + c.dy };
          if (zones.some(function (z) { return hsHit(nb, z, M - 0.5); })) return;
          if (edgeBad(nb)) return;
          var cost = Math.abs(c.dx) + Math.abs(c.dy);
          if (!best || cost < best.cost) best = { dx: c.dx, dy: c.dy, cost: cost };
        });
        if (best) { p.ox += best.dx; p.oy += best.dy; movedAny = true; }
      });
      if (!movedAny) break;
      hsSeparate(V, HS_SEP);
    }
  }
  /* Destination labels: an arrow gets a small name pill when another visible arrow is close to it (so stacked arrows can be told apart).
     The pill goes on the first side (right, left, below, above) that keeps HS_CLEAR px from every other ring, every other pill, the controls and the screen edges. */
  function hsLayoutLabels(P, nog) {
    var vw = innerWidth, vh = innerHeight, M = HS_CLEAR, GP = 16;   /* GP: gap from the 44 px box edge to the pill (CSS uses 16 px), so the pill is >= 8 px from its own ring */
    var V = P.filter(function (p) { var cx = p.x + p.ox, cy = p.y + p.oy; return cx > -p.rw && cx < vw + p.rw && cy > -p.rh && cy < vh + p.rh; });
    V.forEach(function (p) { p.near = V.some(function (q) { return q !== p && (Math.hypot((q.x + q.ox) - (p.x + p.ox), (q.y + q.oy) - (p.y + p.oy)) < HS_NEAR || Math.hypot(q.x - p.x, q.y - p.y) < HS_NEAR); }); });
    hsNearest(V);
    P.forEach(function (p) { if (p.el.classList.contains("hs-near") !== !!p.near) p.el.classList.toggle("hs-near", !!p.near); });
    var L = V.filter(function (p) { return p.near; });
    var rings = V.map(function (p) { var b = hsRing(p); b.p = p; return b; });
    var placed = [], bad = 0;
    L.forEach(function (p) {
      var lb = p.el.querySelector(".lbl"); if (!lb) return;
      var hb = hsBox(p), lw = lb.offsetWidth || p.lw, lh = lb.offsetHeight || p.lh;
      var hcx = (hb.l + hb.r) / 2, hcy = (hb.t + hb.b) / 2;
      /* candidate pill positions. right/left may slide up or down, above/below may slide sideways, so a pill beside an
         arrow near the screen edge can stay on screen and still sit next to its arrow. Order: right, left, below, above; unshifted first. */
      var cands = [];
      function addShifted(side, base, axis) {
        var shifts = [0];
        for (var k = 1; k <= 6; k++) { shifts.push(-6 * k); shifts.push(6 * k); }
        shifts.forEach(function (d, i) {
          var c = { s: side, shift: d, pref: k0(side) * 100 + Math.abs(d) };
          if (side === "right") { c.l = hb.r + GP; c.t = hcy - lh / 2 + d; }
          if (side === "left") { c.l = hb.l - GP - lw; c.t = hcy - lh / 2 + d; }
          if (side === "below") { c.l = hcx - lw / 2 + d; c.t = hb.b + GP; }
          if (side === "above") { c.l = hcx - lw / 2 + d; c.t = hb.t - GP - lh; }
          /* keep the pill attached: it must still overlap the arrow's span along the sliding axis, plus a little */
          if ((side === "right" || side === "left")) { if (c.t + lh < hb.t - 4 || c.t > hb.b + 4) return; }
          else { if (c.l + lw < hb.l - 4 || c.l > hb.r + 4) return; }
          cands.push(c);
        });
      }
      function k0(side) { return { right: 0, left: 1, below: 2, above: 3 }[side]; }
      ["right", "left", "below", "above"].forEach(function (sd) { addShifted(sd); });
      var pick = null, fallback = null, fbScore = Infinity;
      cands.forEach(function (c) {
        var box = { l: c.l, t: c.t, r: c.l + lw, b: c.t + lh }, score = c.pref * 0.01;
        var hard = 0;
        if (box.l < HS_EDGE || box.r > vw - HS_EDGE || box.t < HS_EDGE || box.b > vh - HS_EDGE) hard += 100;
        rings.forEach(function (q) { if (q.p !== p && hsHit(box, q, M)) hard += 50; });
        placed.forEach(function (q) { if (hsHit(box, q, M)) hard += 50; });
        nog.forEach(function (q) { if (hsHit(box, q, M)) hard += 40; });
        if (hard === 0 && (!pick || score < pick.score)) pick = { c: c, box: box, score: score };
        if (hard + score < fbScore) { fbScore = hard + score; fallback = { c: c, box: box }; }
      });
      if (!pick) { pick = fallback; bad++; }
      placed.push(pick.box);
      var st = p.el.style, c = pick.c;
      var lx = (c.s === "below" || c.s === "above") ? Math.round(c.shift) : 0, ly = (c.s === "right" || c.s === "left") ? Math.round(c.shift) : 0;
      if (st.getPropertyValue("--lx") !== lx + "px") st.setProperty("--lx", lx + "px");
      if (st.getPropertyValue("--ly") !== ly + "px") st.setProperty("--ly", ly + "px");
      if (p.el.getAttribute("data-side") !== c.s) p.el.setAttribute("data-side", c.s);
    });
    return { bad: bad };
  }
  (function loop() { if (viewer && !document.hidden) { if (pts.length) drawMeasure(); drawCone(); spreadHotspots(); } requestAnimationFrame(loop); })();

  /* ---------- Keyboard ---------- */
  document.addEventListener("keydown", function (e) {
    if (e.target.closest("input,textarea,dialog")) return;
    if (e.key === "Escape") { if (!$("moreMenu").hidden) setMore(false, true); else if (measuring) { setMeasure(false); measureTrigger().focus(); } else if (openPanel) closeSheet(); }
    else if (e.key === "PageDown" || (e.key === "n" && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); step(1); }
    else if (e.key === "PageUp" || (e.key === "p" && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); step(-1); }
    else if (e.key === "Enter" && measuring && e.target === $("pano")) { e.preventDefault(); $("mAdd").click(); }
  });

  function setPoster(id) { var p = $("poster"); if (id !== T.first) { [].slice.call(p.parentNode.querySelectorAll("source")).forEach(function (s) { s.remove(); }); p.srcset = "gallery/" + id + "-sm.webp 640w, gallery/" + id + ".webp 1600w"; p.src = "gallery/" + id + "-sm.webp"; } }
  /* ---------- Boot ---------- */
  if (!isPhone() && !SHORTQ.matches) showPanel("plan", false);
  if (params.get("panel") && titles[params.get("panel")]) showPanel(params.get("panel"), false);
  /* The 360 view starts on the first interaction (touch, mouse move, key, wheel) so the page paints instantly
     from the cover photo; Pannellum is lazy-loaded then. ?autostart=1 starts it straight away. */
  var started = false;
  function loadPannellum() { return window.pannellum ? Promise.resolve() : new Promise(function (res, rej) { var sc = document.createElement("script"); sc.src = "lib/pannellum.js"; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); }); }
  function start() {
    if (started) return; started = true; document.body.classList.add("live"); EV.forEach(function (e) { removeEventListener(e, start, true); });
    loadPannellum().then(function () {
      if (cur && viewer) return; var id = pendingStart || start0; pendingStart = null;
      go(id, params.get("yaw") != null ? num(params.get("yaw"), 0) : null, params.get("pitch") != null ? num(params.get("pitch"), defPitch) : null, params.get("hfov") != null ? Math.min(115, Math.max(30, num(params.get("hfov"), 100))) : null);
    });
  }
  window.tourStart = start;
  var start0 = byId[params.get("stop")] ? params.get("stop") : T.first, pendingStart = null;
  var EV = ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"];
  // before the viewer exists, navigation just records the target and starts
  var go0 = go; go = function (id, y, p, h) { if (!viewer && !window.pannellum) { if (byId[id]) { start0 = id; cur = id; updateUI(); } if (!started) start(); return; } go0(id, y, p, h); };
  window.tourGo = function (a, b, c, d) { return go(a, b, c, d); };
  cur = start0; updateUI(); setPoster(start0);
  if (params.get("autostart") === "1") start(); else EV.forEach(function (e) { addEventListener(e, start, { capture: true, passive: true }); });

  /* ---------- Round 8: 3D model (tap to load; online only, not available from file://) ---------- */
  (function () {
    var dlg = $("pv3d"), openBtn = $("pv3dOpen"), closeBtn = $("pv3dClose"), frame = $("pv3dFrame"), off = $("pv3dOffline");
    if (!dlg || !openBtn) return;
    var lastFocus = null, ONLINE = location.protocol !== "file:";
    function frameFocusables() {
      try { var d = frame.contentDocument; return Array.prototype.slice.call(d.querySelectorAll('button:not([hidden]):not([disabled]), canvas[tabindex="0"], [href], [tabindex]:not([tabindex="-1"])')).filter(function (el) { return el.offsetParent !== null || el.tagName === "CANVAS"; }); } catch (e) { return []; }
    }
    function openPv() {
      lastFocus = document.activeElement;
      if (ONLINE) { off.hidden = true; frame.hidden = false; if (!frame.getAttribute("src")) frame.setAttribute("src", "preview3d/index.html"); }
      else {
        frame.hidden = true; off.hidden = false;
        if (!off.querySelector("img").getAttribute("src")) off.querySelector("img").setAttribute("src", "preview3d/poster.jpg");
      }
      if (!dlg.open) dlg.showModal();
      closeBtn.focus();
    }
    function closePv() {
      if (dlg.open) dlg.close();
      if (ONLINE && frame.getAttribute("src")) { frame.removeAttribute("src"); frame.hidden = true; }  // free the 3D scene
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    openBtn.onclick = openPv;
    closeBtn.onclick = closePv;
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); closePv(); });
    dlg.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var inner = ONLINE && !frame.hidden ? frameFocusables() : [];
      var list = [closeBtn].concat(inner);
      var act = document.activeElement, inFrame = false;
      try { inFrame = frame.contentDocument && frame.contentDocument.activeElement && inner.indexOf(frame.contentDocument.activeElement) >= 0; } catch (x) {}
      var idx = inFrame ? 1 + inner.indexOf(frame.contentDocument.activeElement) : list.indexOf(act);
      if (idx < 0) idx = 0;
      e.preventDefault();
      var nx = list[(idx + (e.shiftKey ? -1 : 1) + list.length) % list.length];
      nx.focus();
    });
    addEventListener("message", function (e) {
      if (!e.data || e.source !== frame.contentWindow) return;
      if (e.data.type === "pv3d-close") closePv();
      if (e.data.type === "pv3d-focus-close") closeBtn.focus();
    });
  })();
})();
