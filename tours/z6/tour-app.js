/* Z6 tour app (Forge, Dec 11 2026). Plain JS, no dependencies besides vendored Pannellum. */
(function () {
  "use strict";
  var T = window.TOUR, W = window.__WIRE3D || null, TILES = window.TOUR_TILES || {};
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

  /* ---------- facts.json adapter: Dossier schema v1.x (facts_schema.md) + legacy placeholder + flat object ---------- */
  var CAT = { location: "Location", ownership: "Ownership & title", legal: "Legal & parcel", size: "Lot & building size", building: "Building & construction", zoning: "Zoning & allowed uses", tax: "Taxes & value", flood: "Flood & hazards", environmental: "Environmental", utilities: "Utilities", permits: "Permits", schools: "Schools", hoa: "Association", easements: "Easements & restrictions", parking: "Parking & access", ada: "Accessibility", traffic: "Traffic & visibility", amenities: "Nearby", transit: "Walk & transit", airspace: "Drone airspace", systems: "Building systems", condition: "Condition", leases: "Leases & income", expenses: "Operating expenses", listing: "Listing & price", scan: "From the 3D tour" };
  var FactsAdapter = {
    adapt: function (raw) {
      if (!raw || typeof raw !== "object") return null;
      if (raw.schema_version && Array.isArray(raw.facts)) return FactsAdapter.dossier(raw);
      if (raw.sections && Array.isArray(raw.sections)) return { title: (raw.property && raw.property.name) || T.title, subtitle: null, headsUp: [], known: raw.sections.map(function (s) { return { title: s.title, items: (s.items || []).filter(function (it) { return it.value != null && it.value !== ""; }).map(function (it) { return { label: it.label, value: it.value + (it.unit ? " " + it.unit : "") }; }) }; }).filter(function (s) { return s.items.length; }), ask: [], research: [] };
      return { title: T.title, subtitle: null, headsUp: [], known: [{ title: "Details", items: Object.keys(raw).filter(function (k) { return raw[k] != null && typeof raw[k] !== "object"; }).map(function (k) { return { label: k.replace(/_/g, " "), value: String(raw[k]) }; }) }], ask: [], research: [] };
    },
    dossier: function (j) {
      var major = parseInt(j.schema_version, 10); if (major !== 1) console.warn("facts schema " + j.schema_version + " not fully supported");
      var p = j.property || {}, type = p.property_type, groups = {}, order = [], ask = [], research = [];
      (j.facts || []).forEach(function (f) {
        if (f.applies_to && type && type !== "unknown" && f.applies_to !== "both" && f.applies_to !== type) return;
        if (f.status === "unknown" || f.value == null) { (f.source_type === "owner" ? ask : research).push({ id: f.id, label: f.label, how: f.how_to_get }); return; }
        var c = f.category || "other"; if (!groups[c]) { groups[c] = []; order.push(c); }
        groups[c].push({ label: f.label, value: f.answer || f.display, short: f.display, estimate: f.status === "estimate", source: f.source_name, url: /^https?:\/\//.test(f.source_url || "") ? f.source_url : null, notes: f.notes });
      });
      return { title: p.matched_address || p.input_address || T.title, subtitle: p.property_type && p.property_type !== "unknown" ? p.property_type.charAt(0).toUpperCase() + p.property_type.slice(1) + " property" : null,
        headsUp: (j.heads_up || []).map(function (h) { return { title: h.title, detail: h.detail, severity: h.severity }; }),
        known: order.map(function (c) { return { title: CAT[c] || c, items: groups[c] }; }), ask: ask, research: research };
    }
  };
  window.TourFacts = FactsAdapter;
  function el(t, cls, txt, parent) { var e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (parent) parent.appendChild(e); return e; }
  function renderFacts(f) {
    var box = $("facts"); box.textContent = ""; box.className = "facts";
    if (!f) { el("p", null, "Property details are on the way.", box); return; }
    if (f.title && f.title !== T.title) el("p", "addr", f.title, box);
    if (f.subtitle) el("p", "sub", f.subtitle, box);
    if (f.headsUp.length) { el("h3", null, "Good to know", box); f.headsUp.forEach(function (h) { var d = el("details", "heads " + (h.severity || ""), null, box); el("summary", null, h.title, d); el("p", null, h.detail, d); }); }
    f.known.forEach(function (sec, i) {
      var d = el("details", "sec", null, box); if (i < 3) d.open = true; var sm = el("summary", null, null, d); el("span", null, sec.title, sm); el("span", "count", sec.items.length, sm);
      var dl = el("dl", null, null, d);
      sec.items.forEach(function (it) { var row = el("div", "row fact", null, dl); el("dt", null, it.label, row); var dd = el("dd", null, it.value, row);
        if (it.estimate || it.url) { var m = el("span", "meta", null, dd); if (it.estimate) el("span", "badge", "Estimate", m); if (it.url) { var a = el("a", null, "Source", m); a.href = it.url; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", "Source: " + (it.source || "record") + " (opens in a new tab)"); } } });
    });
    if (f.ask.length) {
      el("h3", null, "Ask the owner", box); var card = el("div", "ask", null, box);
      el("p", "sub", "These haven't been confirmed yet. Send them over and we'll get answers for you.", card);
      var ul = el("ul", null, null, card); f.ask.forEach(function (q) { el("li", null, q.label, ul); });
      var btn = el("button", "pill", "Ask about these", card); btn.type = "button";
      btn.onclick = function () { openRequest("I'd like to know:\n" + f.ask.slice(0, 8).map(function (q) { return "• " + q.label; }).join("\n")); };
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

  /* ---------- Room cards (Lumen cards.json) ---------- */
  function renderCard() {
    var c = (window.TOUR_CARDS || {})[cur], box = $("roomCard"); box.textContent = "";
    if (!c) { el("p", null, "More about this space is on the way.", box); return; }
    el("p", "eyebrow", label(byId[cur]), box); el("h3", "headline", c.headline, box); if (c.note) el("p", null, c.note, box);
    if (c.highlights && c.highlights.length) { var ul = el("ul", "hl", null, box); c.highlights.forEach(function (h) { el("li", null, h, ul); }); }
    if (c.fields && c.fields.length) { var dl = el("dl", null, null, box); c.fields.forEach(function (f) { var row = el("div", "row", null, dl); el("dt", null, f.label, row); el("dd", null, f.value, row); }); }
  }

  /* ---------- measure data: camera height above floor (scan units are metres) ---------- */
  /* Scale: Atlas fused metres-per-tour-unit (data/scale.js). Camera height = (stop y - floor y) x k. */
  var SC = window.TOUR_SCALE || null, K = SC ? SC.k : null;
  function camHeight(id) { if (!K || !W || !W.stops || !W.stops[id]) return null; var fy = typeof SC.floor_y === "number" ? SC.floor_y : W.floor; var h = (W.stops[id][1] - fy) * K; return h > 0.4 && h < 5 ? h : null; }
  function ftinRaw(m) { var inch = Math.round(m * 39.3701); return Math.floor(inch / 12) + " ft " + (inch % 12) + " in"; }
  function fmtLen(m) { return SC && SC.measured ? ftinRaw(m) + " · Measured" : "about " + ftinRaw(m) + " (±" + (SC ? SC.pct : 5) + "%)"; }
  window.tourScale = { k: K, ceiling: SC && SC.ceiling_m, fmt: fmtLen };

  /* ---------- Pannellum ---------- */
  var arrowSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  function hsTip(div, a) {
    var t = byId[a.target];
    div.setAttribute("role", "button"); div.tabIndex = 0;
    var dist = K && a.distance_m ? " · about " + Math.max(1, Math.round(a.distance_m * K * 3.281)) + " ft" : "";
    div.setAttribute("aria-label", "Walk to " + label(t) + (dist ? ", about " + Math.max(1, Math.round(a.distance_m * K * 3.281)) + " feet" : ""));
    div.innerHTML = '<div class="ring">' + arrowSvg + '</div><div class="tip" aria-hidden="true"></div>'; div.querySelector(".tip").textContent = label(t) + dist;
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
    var ok = !!camHeight(cur); $("btnMeasure").disabled = !ok;
    $("btnMeasure").setAttribute("aria-label", ok ? "Measure (approximate)" : "Measuring isn't available in this room");
    if (!ok && measuring) setMeasure(false);
  }
  window.tourGo = go; window.tourState = function () { return { cur: cur, loading: loading, pending: !!pending, viewer: viewer }; };

  /* ---------- UI updates ---------- */
  function updateUI() {
    var s = byId[cur];
    $("stopLabel").textContent = label(s); $("stopCount").textContent = (s.idx + 1) + " of " + N;
    document.querySelectorAll("#stopGrid .card").forEach(function (b) { if (b.dataset.id === cur) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    if (!$("p-plan").hidden) { if (planMode === "2d") buildPlan(); else { zoomPlanList(); if (m3) m3.mark(); } }
    if (!$("p-room").hidden) renderCard();
    live(label(s) + ", view " + (s.idx + 1) + " of " + N + ".");
    syncUrl();
  }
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
  });

  /* ---------- Floor plan: scan walls, dots at true positions, crowded spots grouped into chips (tap to zoom) ---------- */
  var cone = null, planZoom = null, PL = { pos: {}, full: null, labels: [] };
  (function () {
    if (W && W.stops) {
      T.scenes.forEach(function (s) { if (W.stops[s.id]) PL.pos[s.id] = [W.stops[s.id][0], W.stops[s.id][2]]; });
      var b = W.bounds.slice(); (W.labels || []).forEach(function (l) { b[1] = Math.min(b[1], l.pos[2] - 0.6); b[3] = Math.max(b[3], l.pos[2] + 0.6); });
      PL.full = [b[0] - 1.2, b[1] - 1.2, b[2] + 1.2, b[3] + 1.2];
      PL.labels = (W.rooms || []).concat(W.labels || []).map(function (r) { return { text: /^Room \(stop/.test(r.text) ? "Fitting room" : r.text, x: r.pos[0], y: r.pos[2] }; });
    } else { T.scenes.forEach(function (s) { if (s.map) PL.pos[s.id] = [s.map.x * 20, s.map.y * 20]; }); PL.full = [-1, -1, 21, 21]; }
  })();
  function planShort(s) { return (window.TOUR_ROOMS_SHORT || {})[s.id] || label(s); }
  function buildPlan() {
    var svg = $("plan"), NS = "http://www.w3.org/2000/svg"; svg.textContent = "";
    var mk = function (t, a, p) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); (p || svg).appendChild(e); return e; };
    var vb = planZoom ? planZoom.vb : PL.full, vw = vb[2] - vb[0], vh = vb[3] - vb[1];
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
    PL.items = items; placeLabels(svg, mk, items, vb, px);
    // chips list (room buttons) when zoomed
    var chips = $("planChips"); chips.textContent = ""; chips.hidden = !planZoom;
    if (planZoom) {
      var back = document.createElement("button"); back.type = "button"; back.className = "pill ghost"; back.textContent = "Show whole plan"; back.onclick = function () { planZoom = null; buildPlan(); $("plan").focus(); };
      chips.appendChild(back);
      planZoom.ids.forEach(function (id) { var c = document.createElement("button"); c.type = "button"; c.className = "chipbtn" + (id === cur ? " cur" : ""); c.textContent = (byId[id].idx + 1) + " · " + planShort(byId[id]);
        if (id === cur) c.setAttribute("aria-current", "true"); c.onclick = function () { go(id); }; chips.appendChild(c); });
    }
  }
  function zoomPlan(ids) {
    var xs = ids.map(function (id) { return PL.pos[id][0]; }), ys = ids.map(function (id) { return PL.pos[id][1]; });
    var cx = (Math.min.apply(0, xs) + Math.max.apply(0, xs)) / 2, cy = (Math.min.apply(0, ys) + Math.max.apply(0, ys)) / 2;
    var fw = PL.full[2] - PL.full[0], fh = PL.full[3] - PL.full[1], w = Math.max(3.2, (Math.max.apply(0, xs) - Math.min.apply(0, xs)) * 1.8, (Math.max.apply(0, ys) - Math.min.apply(0, ys)) * 1.8 * fw / fh), h = w * fh / fw;
    planZoom = { ids: ids, vb: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2] }; buildPlan();
    live("Zoomed in on " + ids.length + " views. Choose one below.");
    var first = $("planChips").querySelector(".chipbtn"); if (first) first.focus();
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
  function zoomPlanList() { var chips = $("planChips"); chips.hidden = false; chips.textContent = "";
    T.scenes.forEach(function (s) { var c = document.createElement("button"); c.type = "button"; c.className = "chipbtn" + (s.id === cur ? " cur" : ""); c.textContent = (s.idx + 1) + " · " + planShort(s); if (s.id === cur) c.setAttribute("aria-current", "true"); c.onclick = function () { go(s.id); }; chips.appendChild(c); }); }
  function start3d() {
    if (m3) { m3.mark(); return; }
    m3 = { mark: function () {} };
    var sc = document.createElement("script"); sc.src = "lib/three-map.js"; sc.onerror = function () { $("plan3dMsg").textContent = "3D view unavailable on this device."; };
    sc.onload = function () { try { init3d(); } catch (e) { console.error(e); $("plan3dMsg").textContent = "3D view unavailable on this device."; } }; document.head.appendChild(sc);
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
    openPanel = name; $("sheet").hidden = false; document.body.classList.add("sheet-open");
    $("sheetTitle").textContent = titles[name];
    ["stops", "plan", "facts", "photos", "room"].forEach(function (n) { $("p-" + n).hidden = n !== name; });
    if (prevPanel !== name) document.querySelector("#sheet .sheetbody").scrollTop = 0; /* a new panel always starts at its top, so 2D/3D/3D preview controls are never scrolled out of view */
    $("btnRoom").setAttribute("aria-expanded", name === "room" ? "true" : "false");
    document.querySelectorAll(".tab").forEach(function (t) { t.setAttribute("aria-expanded", t.dataset.panel === name ? "true" : "false"); });
    if (name === "facts") loadFacts(); if (name === "plan") setPlanMode(planMode); if (name === "room") renderCard();
    if (focus) $("sheetTitle").setAttribute("tabindex", "-1"), $("sheetTitle").focus();
  }
  function closeSheet() { openPanel = null; $("sheet").hidden = true; document.body.classList.remove("sheet-open"); document.querySelectorAll(".tab").forEach(function (t) { t.setAttribute("aria-expanded", "false"); }); if (lastTab) lastTab.focus(); }
  document.querySelectorAll(".tab").forEach(function (t) { t.onclick = function () { lastTab = t; if (openPanel === t.dataset.panel) closeSheet(); else { if (measuring) setMeasure(false); showPanel(t.dataset.panel, true); } }; });
  $("sheetClose").onclick = closeSheet;

  /* ---------- Lightbox ---------- */
  var lbIdx = 0, lbFrom = null;
  function setLb(i) { lbIdx = (i + N) % N; var s = T.scenes[lbIdx]; $("lbImg").src = "gallery/" + s.id + ".webp"; $("lbImg").alt = "Photo at " + label(s); $("lbCap").textContent = label(s); }
  function openLightbox(i, from) { lbFrom = from; setLb(i); $("lightbox").showModal(); }
  $("lbPrev").onclick = function () { setLb(lbIdx - 1); }; $("lbNext").onclick = function () { setLb(lbIdx + 1); };
  $("lbClose").onclick = function () { $("lightbox").close(); };
  $("lbGo").onclick = function () { $("lightbox").close(); go(T.scenes[lbIdx].id); if (isPhone()) closeSheet(); $("pano").focus(); };
  $("lightbox").addEventListener("close", function () { if (lbFrom && document.contains(lbFrom) && !$("sheet").hidden) lbFrom.focus(); });
  $("lightbox").addEventListener("keydown", function (e) { if (e.key === "ArrowLeft") setLb(lbIdx - 1); else if (e.key === "ArrowRight") setLb(lbIdx + 1); });

  /* ---------- Request info (placeholder; no network) ---------- */
  var rq = $("request");
  function openRequest(msg) { $("rqForm").hidden = false; $("rqDone").hidden = true; $("rqErr").textContent = ""; if (msg) $("rqMsg").value = msg; rq.showModal(); $("rqName").focus(); }
  $("btnRequest").onclick = function () { openRequest(); };
  $("btnRoom").onclick = function () { lastTab = $("btnRoom"); if (openPanel === "room") closeSheet(); else { if (measuring) setMeasure(false); showPanel("room", true); } };
  $("rqX").onclick = $("rqCancel").onclick = $("rqOk").onclick = function () { rq.close(); };
  rq.addEventListener("close", function () { $("btnRequest").focus(); });
  $("rqForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var n = $("rqName"), m = $("rqEmail"), bad = [];
    [n, m].forEach(function (f) { f.removeAttribute("aria-invalid"); });
    if (!n.value.trim()) bad.push(n); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.value.trim())) bad.push(m);
    if (bad.length) { bad.forEach(function (f) { f.setAttribute("aria-invalid", "true"); }); $("rqErr").textContent = "Please enter " + bad.map(function (f) { return f === n ? "your name" : "a valid email"; }).join(" and ") + "."; bad[0].focus(); return; }
    // Intentionally no fetch/XHR/mailto: nothing leaves the page.
    $("rqForm").hidden = true; $("rqDone").hidden = false; $("rqDoneT").focus();
  });

  /* ---------- Share ---------- */
  $("btnShare").onclick = function () {
    var u = shareUrl(), s = byId[cur];
    if (navigator.share && matchMedia("(pointer:coarse)").matches) { navigator.share({ title: T.title, text: label(s) + " · " + T.title, url: u }).catch(function () {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast("Link to this view copied"); }, function () { prompt("Copy this link:", u); });
  };
  $("btnFs").onclick = function () { var d = document; if (d.fullscreenElement) d.exitFullscreen(); else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(function () {}); };
  document.addEventListener("fullscreenchange", function () { $("btnFs").setAttribute("aria-label", document.fullscreenElement ? "Exit full screen" : "Full screen"); });

  /* ---------- Measure tool ---------- */
  var measuring = false, pts = [];
  function setMeasure(on) {
    if (SC) { $("mCeil").textContent = "Ceiling height: " + fmtLen(SC.ceiling_m); document.querySelector("#mTitle .badge").textContent = SC.measured ? "Measured" : "Approximate"; }
    measuring = on; $("btnMeasure").setAttribute("aria-pressed", on ? "true" : "false");
    $("measureBar").hidden = !on; $("crosshair").hidden = !on; document.body.classList.toggle("measuring", on); document.body.classList.toggle("measure-open", on);
    if (on) { if (openPanel && isPhone()) closeSheet(); $("mTitle").setAttribute("tabindex", "-1"); $("mTitle").focus(); } else clearMeasure();
    drawMeasure();
  }
  function clearMeasure() { pts = []; $("mResult").textContent = ""; drawMeasure(); }

  function addPoint(pitch, yaw) {
    var h = camHeight(cur); if (!h) return;
    if (pts.length === 1 && pitch > 4) { var d0 = Math.hypot(pts[0].x, pts[0].z), hv = h + d0 * Math.tan(pitch * Math.PI / 180);
      pts.push({ pitch: pitch, yaw: pts[0].yaw, up: true }); $("mResult").textContent = "Height " + fmtLen(hv); $("mResult").dataset.m = hv.toFixed(3); drawMeasure(); return; }
    if (pitch > -4) { $("mResult").textContent = "Pick a point on the floor"; return; }
    var d = h / Math.tan(-pitch * Math.PI / 180); if (d > 25) { $("mResult").textContent = "Too far away to measure"; return; }
    if (pts.length >= 2) pts = [];
    pts.push({ pitch: pitch, yaw: yaw, x: d * Math.sin(yaw * Math.PI / 180), z: d * Math.cos(yaw * Math.PI / 180) });
    if (pts.length === 2) { var m = Math.hypot(pts[0].x - pts[1].x, pts[0].z - pts[1].z); $("mResult").textContent = fmtLen(m); $("mResult").dataset.m = m.toFixed(3); }
    else $("mResult").textContent = "Point 1 set. Add a second point.";
    drawMeasure();
  }
  window.tourMeasure = { add: addPoint, height: camHeight, points: function () { return pts; } };
  $("btnMeasure").onclick = function () { setMeasure(!measuring); };
  $("mClose").onclick = function () { setMeasure(false); $("btnMeasure").focus(); };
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
  function placeLabel(svg, a, b, w, h) {
    var g = svg.querySelector(".lbl"); if (!g) return;
    var rect = g.querySelector("rect"), tx = g.querySelector("text");
    var tw = tx.getComputedTextLength() || 90, pw = Math.ceil(tw + 24), ph = 28, R = 8 + 1.5, gap = 8, m = 6;
    rect.setAttribute("width", pw); tx.setAttribute("x", pw / 2);
    var sr = svg.getBoundingClientRect();
    var obs = [".top", "#measureBar", "#tabbar", "#navpill", "#sheet"].map(function (q) { return document.querySelector(q); })
      .filter(function (e) { return e && !e.hidden && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden"; })
      .map(function (e) { var r = e.getBoundingClientRect(); return [r.left - sr.left - 4, r.top - sr.top - 4, r.right - sr.left + 4, r.bottom - sr.top + 4]; })
      .filter(function (r) { return r[2] > r[0] && r[3] > r[1]; });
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
  (function loop() { if (viewer && !document.hidden) { if (pts.length) drawMeasure(); drawCone(); } requestAnimationFrame(loop); })();

  /* ---------- Keyboard ---------- */
  document.addEventListener("keydown", function (e) {
    if (e.target.closest("input,textarea,dialog")) return;
    if (e.key === "Escape") { if (measuring) { setMeasure(false); $("btnMeasure").focus(); } else if (openPanel) closeSheet(); }
    else if (e.key === "PageDown" || (e.key === "n" && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); step(1); }
    else if (e.key === "PageUp" || (e.key === "p" && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); step(-1); }
    else if (e.key === "Enter" && measuring && e.target === $("pano")) { e.preventDefault(); $("mAdd").click(); }
  });

  function setPoster(id) { var p = $("poster"); if (id !== T.first) { p.srcset = "gallery/" + id + "-sm.webp 640w, gallery/" + id + ".webp 1600w"; p.src = "gallery/" + id + "-sm.webp"; } }
  /* ---------- Boot ---------- */
  if (!isPhone()) showPanel("plan", false);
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

  /* ---------- Round 8: 3D preview (tap to load; online only, not available from file://) ---------- */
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
