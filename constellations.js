/* Chrysanthemum: constellations. One document (constellations/all); star documents are never written. */
"use strict";
window.ChrCon = (function () {a/* Chrysanthemum: constellations. One document (constellations/all); star documents are never written. */
"use strict";
window.ChrCon = (function () {
  let items = {}, started = false, draft = null, root = null, bar = null;
  const cache = new Map();                              // id -> sampled curve
  const seen = new Map(), glides = new Map();           // last drawn positions, and stars in flight
  let loaded = false, grab = null, free = false, hint = null;
  const $el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (text, fn, cls) => { const b = $el("button", cls || "con-link", text); b.type = "button"; b.addEventListener("click", fn); return b; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const pairs = (f) => { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i], f[i + 1]]); return p; };

  function curve(flat) {                                // centripetal Catmull-Rom with arc lengths
    const p = pairs(flat), pts = p.length ? [p[0]] : [];
    if (p.length > 1) {
      const n = p.length, e = [mix(p[1], p[0], 2), ...p, mix(p[n - 2], p[n - 1], 2)];
      for (let i = 0; i < n - 1; i++) {
        const [a, b, c, d] = e.slice(i, i + 4), k = (x, y) => Math.max(1e-3, Math.sqrt(dist(x, y)));
        const t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d);
        const steps = n > 13 ? 6 : 24;                  // long freehand paths need fewer
        for (let s = 1; s <= steps; s++) {
          const t = t1 + (t2 - t1) * s / steps;
          const A = mix(a, b, t / t1), B = mix(b, c, (t - t1) / (t2 - t1)), C = mix(c, d, (t - t2) / (t3 - t2));
          pts.push(mix(mix(A, B, t / t2), mix(B, C, (t - t1) / (t3 - t1)), (t - t1) / (t2 - t1)));
        }
      }
    }
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + dist(pts[i - 1], pts[i]));
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    return { pts, len, total: len[len.length - 1] || 0,
      ax: (Math.min(...xs) + Math.max(...xs)) / 2, ay: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  function at(c, u) {
    if (c.pts.length < 2) return c.pts[0];
    const d = u * c.total;
    let lo = 1, hi = c.pts.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (c.len[mid] < d) lo = mid + 1; else hi = mid; }
    return mix(c.pts[lo - 1], c.pts[lo], (d - c.len[lo - 1]) / ((c.len[lo] - c.len[lo - 1]) || 1));
  }

  async function listen() {
    started = true;
    try {
      const fs = await loadFirestore();
      fs.onSnapshot(fs.doc(window._firebase.db, "constellations", "all"),
        (s) => { items = (s.exists() && s.data().items) || {}; cache.clear(); loaded = true; if (root) list(); },
        (e) => { console.error("constellations:", e); items = {}; cache.clear(); started = false; });
    } catch (e) { console.error(e); started = false; }
  }

  // Runs once a frame, before threads and stars are drawn.
  function frame(ts) {
    const fb = window._firebase;
    if (!started && fb && fb.auth && fb.auth.currentUser) listen();
    const byId = new Map();
    for (const s of stars) {
      if (s.type === "bigbang" || s.type === "confession") continue;
      if (s.hx === undefined) { s.hx = s.x; s.hy = s.y; }
      s.x = s.hx; s.y = s.hy; s.cid = undefined;
      byId.set(s.id, s);
    }
    const all = Object.entries(items).filter(([id]) => !draft || id !== draft.id);
    if (draft) all.push([draft.id, draft]);
    const cx = cam.x + canvas.width / 2, cy = cam.y + canvas.height / 2, shown = [];
    for (const [id, it] of all) {
      let c = it === draft ? curve(it.path) : cache.get(id);
      if (!c) cache.set(id, c = curve(it.path));
      const m = it.members.map(q => byId.get(q.starId)).filter(Boolean);
      if (!m.length || !c.pts.length) { if (it === draft) shown.push({ id, c, it, m: [] }); continue; }
      // flat while editing or with reduced motion; otherwise depth grows away from the shape's centre
      const flat = it === draft || binaryReduceMotion;
      const dx = flat ? 0 : cx - c.ax, dy = flat ? 0 : cy - c.ay;
      m.forEach((s, i) => {
        const q = at(c, it.members.find(r => r.starId === s.id).t), l = pxLayerOf(s);
        s.x = q[0] + PX_LAG[l] * dx - pxOX[l];
        s.y = q[1] + PX_LAG[l] * dy - pxOY[l];
        s.cid = id;
        s.ct = it.members.find(r => r.starId === s.id).t;
      });
      shown.push({ id, c, it, m, dx, dy });
    }
    glide(byId, ts);
    for (const { id, c, it, m, dx = 0, dy = 0 } of shown) {   // after gliding, so ends meet the drawn stars exactly
      if (it === draft) guide(c, m, dx, dy);
      pulse(id, c, m, ts);
      if (it === draft) for (const p of pairs(it.path)) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 6 / cam.zoom, 0, Math.PI * 2);
        ctx.lineWidth = 1 / cam.zoom; ctx.strokeStyle = "rgba(226,218,208,0.6)"; ctx.stroke();
      }
    }
  }

  function glide(byId, ts) {
    for (const [id, s] of byId) {                       // joining or leaving is a short glide, never a jump
      const was = seen.get(id), l = pxLayerOf(s);
      if (was && was.cid !== s.cid && !binaryReduceMotion) glides.set(id, { x: was.x, y: was.y, t0: ts });
      const g = glides.get(id);
      if (g) {
        const p = (ts - g.t0) / 900;
        if (p >= 1) glides.delete(id);
        else { const k = motionEase(Math.max(0, p)), from = mix([g.x - pxOX[l], g.y - pxOY[l]], [s.x, s.y], k); s.x = from[0]; s.y = from[1]; }
      }
      if (loaded) seen.set(id, { x: s.x + pxOX[l], y: s.y + pxOY[l], cid: s.cid });
    }
  }

  function guide(c, m) {                                // shaping aid, only while editing
    if (c.pts.length < 2) return;
    ctx.save(); ctx.setLineDash([3 / cam.zoom, 9 / cam.zoom]); ctx.lineWidth = 1 / cam.zoom; ctx.strokeStyle = "rgba(170,160,255,0.35)";
    ctx.beginPath(); c.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); ctx.restore();
  }

  // A small mote carries a silent message star to star. Each star answers softly; at the end the unseen thread glimmers once.
  // All sizes are in screen pixels, so it stays visible at every zoom.
  const runs = new Map(), SPEED = 420, ANSWER = 900, FLASH = 2600, REST = 700;
  const TAIL = 38, WIDE = 2.6, BLUE = "110,175,255";    // streak length and width at its head
  function pulse(id, c, members, ts) {
    if (binaryReduceMotion || members.length < 2 || c.pts.length < 2) return;
    const list = [...members].sort((a, b) => a.ct - b.ct), n = list.length;
    const P = list.map(s => [s.x + pxWx(s), s.y + pxWy(s)]);       // where each star is drawn, parallax included
    const D = [];
    for (let i = 0; i < n - 1; i++) D.push(Math.max(1, dist(P[i], P[i + 1])));
    let r = runs.get(id);
    if (!r || (r.flash && ts >= r.flash + FLASH + REST) || ts - r.last > 2000) runs.set(id, r = { leg: 0, u: 0, last: ts, flash: 0, hit: [ts] });
    let step = SPEED * Math.min(100, ts - r.last) / 1000; r.last = ts;
    while (step > 0 && r.leg < n - 1) {                             // leg + fraction: panning never makes it jump
      const left = (1 - r.u) * D[r.leg];
      if (step < left) { r.u += step / D[r.leg]; step = 0; } else { step -= left; r.leg++; r.u = 0; r.hit[r.leg] = ts; }
    }
    const px = 1 / cam.zoom;
    const col = list.map(s => starColorPalette(s.color || "white")[1]);
    const glow = (sprite, p, rad, a) => { ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sprite, p[0] - rad, p[1] - rad, rad * 2, rad * 2); };
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    P.forEach((p, i) => {                                          // the star listens, then replies: a breath and a faint ripple
      const k = (ts - r.hit[i]) / ANSWER;
      if (!(k >= 0 && k < 1)) return;
      const e = k < 0.18 ? k / 0.18 : Math.pow((1 - k) / 0.82, 2);
      glow(binaryGasSprite(col[i]), p, (14 + 8 * k) * px, 0.6 * e);
      ctx.globalAlpha = 0.28 * (1 - k) * Math.min(1, k * 8); ctx.strokeStyle = "rgb(" + col[i] + ")"; ctx.lineWidth = 0.8 * px;
      ctx.beginPath(); ctx.arc(p[0], p[1], (5 + 19 * k * (2 - k)) * px, 0, Math.PI * 2); ctx.stroke();
    });

    if (r.leg < n - 1) {
      const i = r.leg, p = mix(P[i], P[i + 1], r.u);
      const len = Math.min(TAIL * px, r.u * D[i]);
      if (len > 0.5) {                        // a shooting-star sliver: fine bright tip, tapering away to nothing
        const q = mix(P[i], P[i + 1], r.u - len / D[i]);
        const nx = -(P[i + 1][1] - P[i][1]) / D[i], ny = (P[i + 1][0] - P[i][0]) / D[i];
        const sliver = (w, mid, tip) => {
          const g = ctx.createLinearGradient(q[0], q[1], p[0], p[1]), h = w * px / 2;
          g.addColorStop(0, "rgba(" + BLUE + ",0)"); g.addColorStop(0.65, "rgba(" + BLUE + "," + mid + ")"); g.addColorStop(1, tip);
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(q[0], q[1]);
          ctx.lineTo(p[0] + nx * h, p[1] + ny * h);
          ctx.arc(p[0], p[1], h, Math.atan2(ny, nx), Math.atan2(ny, nx) - Math.PI, true);
          ctx.closePath(); ctx.fill();
        };
        ctx.globalAlpha = 1;
        sliver(WIDE * 3, 0.07, "rgba(" + BLUE + ",0.22)");     // thin blue halo
        sliver(WIDE, 0.55, "rgba(235,246,255,0.98)");          // white-hot core
      }
    } else {
      if (!r.flash) r.flash = ts;
      const k = (ts - r.flash) / FLASH;
      if (k < 1) {                                  // the thread slowly breathes into view, then away
        const fade = Math.pow(Math.sin(Math.PI * k), 2);
        ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = "rgb(" + BLUE + ")";
        ctx.globalAlpha = 0.025 * fade; ctx.lineWidth = 3 * px; ctx.stroke();
        ctx.globalAlpha = 0.11 * fade; ctx.lineWidth = 0.7 * px; ctx.stroke();
      }
    }
    ctx.restore();
  }

  // New stars may not be planted on a path or on a member's empty home spot.
  function blocks(x, y) {
    return stars.some(s => s.cid && Math.hypot(x - s.hx, y - s.hy) < 70) ||
      Object.entries(items).some(([id, it]) => (cache.get(id) || curve(it.path)).pts.some(p => dist(p, [x, y]) < 40));
  }

  async function write(change) {
    const fs = await loadFirestore(), ref = fs.doc(window._firebase.db, "constellations", "all");
    await withTimeout(fs.runTransaction(window._firebase.db, async (tx) => {
      const snap = await tx.get(ref), next = { ...((snap.exists() && snap.data().items) || {}) };
      change(next);
      tx.set(ref, { schema: 1, items: next });
    }), 15000);
  }
  const fail = (m) => Object.assign(new Error(m), { say: m });

  async function save() {
    const d = draft, n = d.members.length, c = curve(d.path);
    if (d.busy) return;
    if (d.members.some((m, i) => i && (m.t - d.members[i - 1].t) * c.total < 69)) return alert("some stars are too close. tap even out, or lengthen the path.");
    if (d.path.length < 4 || c.total < (n - 1) * 70) return alert("draw a longer path for " + n + " stars.");
    const slots = d.members.map(m => at(c, m.t));
    const bin = _binCentre();
    if (c.pts.some(p => dist(p, [bin.x, bin.y]) < BIN_HOLE + 20)) return alert("the path crosses the binary system.");
    if (stars.some(s => !s.cid && s.hx !== undefined && slots.some(q => dist(q, [s.hx, s.hy]) < 70)) &&
        !confirm("a star here will sit close to another star. save anyway?")) return;
    d.busy = true;
    try {
      await write((next) => {
        if ((next[d.id] ? next[d.id].rev : 0) !== d.rev) throw fail("changed elsewhere. cancel and open it again.");
        for (const [id, o] of Object.entries(next)) {
          if (id === d.id) continue;
          if (o.members.some(m => d.members.some(k => k.starId === m.starId))) throw fail("a star already belongs to " + o.name + ".");
          const other = curve(o.path).pts;
          if (c.pts.some(p => other.some(q => dist(p, q) < 80))) throw fail("this path is too close to " + o.name + ".");
        }
        next[d.id] = { name: d.name, description: d.description, members: d.members, path: d.path,
          rev: d.rev + 1, createdAt: d.createdAt || Date.now(), updatedAt: Date.now() };
      });
      leave();
    } catch (e) { d.busy = false; alert(e.say || "couldn't save. your draft is still here."); }
  }

  function stop() { draft = null; grab = null; if (bar) bar.remove(); bar = null; }
  function leave() { if (history.state && history.state.con) history.back(); else { close(); stop(); } }
  window.addEventListener("popstate", () => { close(); stop(); });      // Android Back

  // Edit mode: drag a control point, or slide a star along the path between its neighbours.
  function pick(x, y) {
    const w = screenToWorld(x, y), q = [w.x, w.y], c = curve(draft.path), reach = 28 / cam.zoom;
    let best = null, bd = reach;
    pairs(draft.path).forEach((p, i) => { const d = dist(p, q); if (d < bd) { bd = d; best = { point: i * 2 }; } });
    if (c.pts.length > 1) draft.members.forEach((m, i) => { const d = dist(at(c, m.t), q); if (d < bd - 1) { bd = d; best = { star: i }; } });
    return best;
  }
  function move(x, y) {
    const w = screenToWorld(x, y);
    if (grab.stroke) {
      const p = [w.x, w.y], s = grab.stroke;
      if (!s.length || dist(s[s.length - 1], p) > 4 / cam.zoom) s.push(p);
      if (s.length > 1) draft.path = s.slice(-600).flatMap(q => [Math.round(q[0]), Math.round(q[1])]);
      return;
    }
    if (grab.point !== undefined) { draft.path[grab.point] = Math.round(w.x); draft.path[grab.point + 1] = Math.round(w.y); return; }
    const c = curve(draft.path), m = draft.members, i = grab.star, gap = 70 / c.total;
    let n = 0;
    c.pts.forEach((p, k) => { if (dist(p, [w.x, w.y]) < dist(c.pts[n], [w.x, w.y])) n = k; });
    const lo = i ? m[i - 1].t + gap : 0, hi = i < m.length - 1 ? m[i + 1].t - gap : 1;
    if (lo <= hi) m[i].t = Math.min(hi, Math.max(lo, c.len[n] / c.total));
  }
  function pointer(e) {                                  // runs before the sky's own handlers
    if (!draft) return;
    if (e.touches && e.touches.length > 1) { grab = null; return; }    // a second finger means pinch
    if (e.type === "mousemove" && grab && !e.buttons) grab = null;
    const t = e.touches ? e.touches[0] : e;
    if (e.type === "touchstart" || e.type === "mousedown") { if (e.target !== canvas) return; grab = free ? { stroke: [] } : pick(t.clientX, t.clientY); if (!grab) return;
      if (grab.stroke) move(t.clientX, t.clientY); }
    else if (!grab) return;
    else if (e.type === "touchmove" || e.type === "mousemove") move(t.clientX, t.clientY);
    e.preventDefault(); e.stopPropagation();
    if (grab.stroke && (e.type === "touchend" || e.type === "mouseup")) finish(grab.stroke);
    if (e.type === "touchend" || e.type === "touchcancel" || e.type === "click" || (e.type === "mouseup" && grab.point === undefined && grab.star === undefined)) grab = null;
  }
  for (const n of ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup", "click"])
    window.addEventListener(n, pointer, { capture: true, passive: false });
  function draw() {
    close(); closeControlCentre();
    free = false;
    bar = $el("div", "con-bar");
    const say = () => free ? "draw with one finger. two fingers move the sky." : "tap up to " + draft.members.length + " points, or draw freehand.";
    hint = $el("p", "modal-date", say());
    const mode = btn("draw freehand", () => { free = !free; mode.textContent = free ? "tap points" : "draw freehand"; hint.textContent = say(); });
    bar.append(hint, mode,
      btn("undo point", () => draft.path.splice(-2)), btn("clear", () => draft.path.length = 0),
      btn("even out", () => draft.members.forEach((m, i) => m.t = i / (draft.members.length - 1))),
      btn("cancel", leave), btn("save", save));
    document.body.appendChild(bar);
  }
  function tap(w) {
    if (free) return;
    if (draft.path.length < draft.members.length * 2) draft.path.push(Math.round(w.x), Math.round(w.y));
    else hint.textContent = "one point per star (" + draft.members.length + "). undo, drag a point, or draw freehand.";
  }
  // Turns a finger stroke into a light set of control points (Douglas-Peucker, at most 64).
  function simplify(pts, eps) {
    const a = pts[0], b = pts[pts.length - 1], L = dist(a, b) || 1;
    let far = 0, at_ = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], u = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L)));
      const d = dist(p, mix(a, b, u));
      if (d > far) { far = d; at_ = i; }
    }
    return far > eps ? [...simplify(pts.slice(0, at_ + 1), eps).slice(0, -1), ...simplify(pts.slice(at_), eps)] : [a, b];
  }
  function finish(stroke) {
    if (stroke.length < 2) return;
    let eps = 5 / cam.zoom, out = simplify(stroke, eps);
    while (out.length > 64) out = simplify(stroke, eps *= 1.4);
    draft.path = out.flatMap(p => [Math.round(p[0]), Math.round(p[1])]);
    draft.members.forEach((m, i) => m.t = i / (draft.members.length - 1));
  }

  const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const count_ = (n) => (WORDS[n] || n) + (n === 1 ? " star" : " stars");
  const starOf = (sid) => stars.find(x => x.id === sid);
  const label = (s) => s.title || String(s.memory || "").slice(0, 40) || "unnamed star";
  const nameFor = (sid) => (Object.values(items).find(o => o.members.some(m => m.starId === sid)) || {}).name || "";
  const day = (v) => { const d = v && new Date(v.toMillis ? v.toMillis() : v); return d && !isNaN(d) ? d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : ""; };
  let cur = null, menuOpen = false;

  function sigil(it) {                                   // the constellation's own shape, in miniature
    const c = curve(it.path), ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 40 40"); svg.setAttribute("class", "con-sigil"); svg.setAttribute("aria-hidden", "true");
    if (!c.pts.length) return svg;
    const xs = c.pts.map(p => p[0]), ys = c.pts.map(p => p[1]);
    const k = 30 / Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const P = (p) => [20 + (p[0] - c.ax) * k, 20 + (p[1] - c.ay) * k];
    const node = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const n in attrs) e.setAttribute(n, attrs[n]); svg.append(e); };
    node("polyline", { points: c.pts.map(p => P(p).join()).join(" ") });
    it.members.forEach(m => { const q = P(at(c, m.t)); node("circle", { cx: q[0], cy: q[1], r: 1.7 }); });
    return svg;
  }
  const clearViews = () => root.querySelectorAll(".modal-media").forEach(m => ChrMedia.clearView(m));

  function shell(title, back) {
    clearViews(); root.replaceChildren();
    const card = $el("div", "modal-card"), top = $el("div", "con-top"), body = $el("div", "con-body");
    if (back) top.append(btn("‹ " + back[0], back[1], "con-link con-back"));
    top.append($el("span", "con-gap"));
    const x = btn("×", leave, "con-link con-x"); x.setAttribute("aria-label", "Close"); top.append(x);
    card.append(top, $el("h2", "con-title", title), body);
    root.append($el("div", "modal-backdrop"), card);
    card.top = top; card.body = body;
    return card;
  }
  function menu(card, groups) {
    const b = btn("manage", () => { menuOpen = !menuOpen; m.hidden = !menuOpen; b.setAttribute("aria-expanded", menuOpen); });
    const m = $el("div", "con-menu"); m.hidden = true; menuOpen = false; b.setAttribute("aria-expanded", "false");
    groups.forEach(g => { const d = $el("div"); g.forEach(([t, fn, cls]) => d.append(btn(t, fn, "con-link " + (cls || "")))); m.append(d); });
    card.top.insertBefore(b, card.top.lastChild); card.append(m);
  }
  const home = () => { cur = null; delete root.dataset.view; list(); };
  const show = (id) => { cur = id; delete root.dataset.view; list(); };

  function row(title, meta, fn, mark) {
    const r = btn("", fn, "con-row"), t = $el("span", "con-text");
    t.append($el("span", "con-name", title)); if (meta) t.append($el("span", "con-meta", meta));
    r.append(mark || $el("span", "con-dot"), t);
    return r;
  }

  function list() {                                      // renders the catalogue, or the open record
    if (root.dataset.view === "edit") return;
    const adding = root.dataset.add;
    if (cur && items[cur] && !adding) return detail(cur);
    cur = null;
    const card = shell(adding ? "Add to a constellation" : "Constellations");
    const all = Object.entries(items).sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0));
    if (!adding) menu(card, [[["new constellation", () => edit(null)]]]);
    card.body.append($el("p", "con-note", !loaded ? "reading the sky…" : adding ? "choose where this star belongs" : all.length ? all.length + (all.length === 1 ? " record" : " records") + " in the archive" : "nothing has been named yet"));
    all.forEach(([id, it]) => card.body.append(row(it.name, [count_(it.members.length), day(it.createdAt)].filter(Boolean).join(", "),
      () => adding ? add(id, adding) : show(id), sigil(it))));
    if (adding || (loaded && !all.length)) card.body.append(btn("begin a new constellation", () => edit(null)));
  }

  function detail(id) {
    const it = items[id], card = shell(it.name, ["catalogue", home]);
    menu(card, [
      [["rename or describe", () => rename(id)], ["reshape connections", () => edit(id)]],
      [["add stars", () => adder(id)], ["remove stars", () => remover(id)]],
      [["new constellation", () => edit(null)], ["delete constellation", () => erase(id), "con-danger"]]
    ]);
    if (it.description) card.body.append($el("p", "con-desc", it.description));
    card.body.append($el("p", "con-note", [count_(it.members.length), day(it.createdAt) && "named " + day(it.createdAt)].filter(Boolean).join(", ")));
    [...it.members].sort((a, b) => a.t - b.t).forEach(m => {
      const s = starOf(m.starId);
      if (!s) return;
      card.body.append(row(label(s), day(s.createdAt), () => openMemoryModal(s, true)));   // the app's own star viewer
    });
  }

  function form(title, id) {
    root.dataset.view = "edit";
    return shell(title, ["back", () => id ? show(id) : home()]);
  }
  function rename(id) {
    const it = items[id], card = form("Rename", id), name = $el("input"), desc = $el("textarea");
    name.maxLength = 60; desc.maxLength = 500; name.value = it.name; desc.value = it.description || ""; desc.placeholder = "description (optional)";
    const ok = btn("save", async () => {
      if (!name.value.trim()) return alert("a name is needed.");
      ok.disabled = true;
      try {
        await write((next) => {
          if (!next[id] || next[id].rev !== it.rev) throw fail("changed elsewhere. open it again.");
          next[id] = { ...next[id], name: name.value.trim(), description: desc.value.trim(), rev: it.rev + 1, updatedAt: Date.now() };
        });
        show(id);
      } catch (e) { ok.disabled = false; alert(e.say || "couldn't save. try again."); }
    });
    card.body.append(name, desc, ok);
  }
  function adder(id) {
    const card = form("Add stars", id), taken = new Set(Object.values(items).flatMap(o => o.members.map(m => m.starId)));
    const free_ = stars.filter(s => s.hx !== undefined && !taken.has(s.id));
    card.body.append($el("p", "con-note", free_.length ? "touch a star to add it to the end of the line" : "every star already belongs somewhere"));
    free_.forEach(s => card.body.append(row(label(s), day(s.createdAt), async () => { if (await add(id, s.id, true)) adder(id); })));
  }
  function remover(id) {
    const it = items[id], card = form("Remove stars", id);
    card.body.append($el("p", "con-note", it.members.length > 2 ? "a removed star returns home. it is not deleted." : "a constellation keeps at least two stars. delete it instead."));
    it.members.forEach(m => {
      const s = starOf(m.starId);
      const r = row(s ? label(s) : "missing star", "remove", async () => {
        if (!confirm("remove this star from " + it.name + "?")) return;
        try {
          await write((next) => {
            const n = next[id];
            if (!n || n.members.length <= 2) throw fail("a constellation keeps at least two stars.");
            next[id] = { ...n, members: n.members.filter(q => q.starId !== m.starId), rev: n.rev + 1, updatedAt: Date.now() };
          });
          items[id] = { ...items[id], members: items[id].members.filter(q => q.starId !== m.starId) };
          remover(id);
        } catch (e) { alert(e.say || "couldn't remove it. try again."); }
      });
      r.disabled = it.members.length <= 2;
      card.body.append(r);
    });
  }
  async function erase(id) {
    if (!confirm("delete " + items[id].name + "? its stars return home.")) return;
    try { await write((next) => delete next[id]); delete items[id]; cache.delete(id); home(); }
    catch (_) { alert("couldn't delete. try again."); }
  }

  // Appends a star as the last member and spaces everyone evenly along the path, lengthening it only if too short.
  let adding_ = false;
  async function add(id, sid, stay) {
    if (adding_) return;
    adding_ = true;
    let ok = false, done = null;
    try {
      await write((next) => {
        const it = next[id];
        if (!it) throw fail("that constellation is gone.");
        if (Object.values(next).some(o => o.members.some(m => m.starId === sid))) throw fail("this star already belongs to a constellation.");
        if (it.members.length >= 30) throw fail("that constellation is full.");
        const ids = [...it.members].sort((a, b) => a.t - b.t).map(m => m.starId).concat(sid);
        const path = it.path.slice(), short = (ids.length - 1) * 72 - curve(path).total;
        if (short > 0) {
          const p = pairs(path), a = p[p.length - 2], b = p[p.length - 1], L = dist(a, b) || 1, ext = Math.max(90, short + 10);
          path.push(Math.round(b[0] + (b[0] - a[0]) / L * ext), Math.round(b[1] + (b[1] - a[1]) / L * ext));
          const pts = curve(path).pts, bin = _binCentre();
          if (pts.some(q => dist(q, [bin.x, bin.y]) < BIN_HOLE + 20) || Object.entries(next).some(([k, o]) => k !== id && curve(o.path).pts.some(q => pts.some(r => dist(q, r) < 80))))
            throw fail("there isn't room at the end of this path. reshape it first.");
        }
        next[id] = done = { ...it, path, members: ids.map((s, i) => ({ starId: s, t: i / (ids.length - 1) })), rev: it.rev + 1, updatedAt: Date.now() };
      });
      ok = true;
      if (stay) { items[id] = done; cache.delete(id); } else leave();
    } catch (e) { alert(e.say || "couldn't add the star. try again."); }
    adding_ = false;
    return ok;
  }

  function edit(id) {
    const it = items[id] || {}, picked = (it.members || []).map(m => m.starId);
    if (!id && root.dataset.add) picked.push(root.dataset.add);
    const card = form(id ? "Reshape" : "A new constellation", id), fields = $el("div", "field-group");
    const name = $el("input"), desc = $el("textarea"), find = $el("input"), count = $el("p", "modal-date"), box = $el("div", "con-stars");
    name.maxLength = 60; desc.maxLength = 500; name.placeholder = "name"; desc.placeholder = "description (optional)"; find.placeholder = "search stars";
    name.value = it.name || ""; desc.value = it.description || "";
    const taken = new Set(Object.entries(items).filter(([k]) => k !== id).flatMap(([, o]) => o.members.map(m => m.starId)));
    const rows = stars.filter(s => s.hx !== undefined && !taken.has(s.id)).map((s) => {
      const row = $el("div", "con-star"), label = s.title || String(s.memory || "").slice(0, 40), more = $el("div");
      const pick = btn("", () => { const i = picked.indexOf(s.id); if (i >= 0) picked.splice(i, 1); else if (picked.length < 30) picked.push(s.id); paint(); }, "con-pick");
      const view = btn("view", () => {
        const open = more.hasChildNodes();
        rows.forEach(r => { ChrMedia.clearView(r.media); r.more.replaceChildren(); });
        if (open) return;
        const media = $el("div", "modal-media"); more.append($el("p", "modal-memory", s.memory), media);
        row.media = media; ChrMedia.renderInto(media, s.media);
      });
      row.append(pick, view, more);
      Object.assign(row, { id: s.id, label, pick, more });
      box.append(row);
      return row;
    });
    function paint() {
      count.textContent = count_(picked.length) + " chosen, joined in the order you touch them";
      rows.forEach(r => { const i = picked.indexOf(r.id); r.pick.textContent = r.label; r.pick.dataset.n = i < 0 ? "·" : i + 1; r.pick.setAttribute("aria-pressed", i >= 0); });
    }
    find.addEventListener("input", () => rows.forEach(r => r.hidden = !r.label.toLowerCase().includes(find.value.toLowerCase())));
    fields.append(name, desc, find);
    card.body.append(fields, count, box, btn("shape it in the sky", () => {
      const ids = picked.filter(p => rows.some(r => r.id === p));
      if (!name.value.trim() || ids.length < 2) return alert("add a name and at least two stars.");
      draft = { id: id || "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), rev: it.rev || 0, createdAt: it.createdAt,
        name: name.value.trim(), description: desc.value.trim(), path: (it.path || []).slice(),
        members: ids.map((s, i) => ({ starId: s, t: i / (ids.length - 1) })) };
      if ((it.members || []).map(m => m.starId).join() === ids.join()) draft.members = it.members.map(m => ({ ...m }));
      draw();
    }));
    paint();
  }
  function open(sid) {
    if (root) return;
    cur = null;
    if (controlCentre) controlCentre.pause();
    history.pushState({ con: 1 }, "");
    root = $el("div", "modal con-modal"); if (typeof sid === "string") root.dataset.add = sid; document.body.appendChild(root); list();
  }
  function close() {
    if (!root) return;
    if (document.querySelector("#memory-modal.over-archive.is-open")) closeMemoryModal();   // Android Back
    clearViews();
    root.remove(); root = null;
    if (controlCentre) controlCentre.resume();
  }
  const api = { frame, blocks, open, tap, nameFor, addStar: (sid) => open(sid), get editing() { return !!draft; } };
  return api;
})();

  let items = {}, started = false, draft = null, root = null, bar = null;
  const cache = new Map();                              // id -> sampled curve
  const seen = new Map(), glides = new Map();           // last drawn positions, and stars in flight
  let loaded = false, grab = null, free = false, hint = null;
  const $el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (text, fn, cls) => { const b = $el("button", cls || "con-link", text); b.type = "button"; b.addEventListener("click", fn); return b; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const pairs = (f) => { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i], f[i + 1]]); return p; };

  function curve(flat) {                                // centripetal Catmull-Rom with arc lengths
    const p = pairs(flat), pts = p.length ? [p[0]] : [];
    if (p.length > 1) {
      const n = p.length, e = [mix(p[1], p[0], 2), ...p, mix(p[n - 2], p[n - 1], 2)];
      for (let i = 0; i < n - 1; i++) {
        const [a, b, c, d] = e.slice(i, i + 4), k = (x, y) => Math.max(1e-3, Math.sqrt(dist(x, y)));
        const t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d);
        const steps = n > 13 ? 6 : 24;                  // long freehand paths need fewer
        for (let s = 1; s <= steps; s++) {
          const t = t1 + (t2 - t1) * s / steps;
          const A = mix(a, b, t / t1), B = mix(b, c, (t - t1) / (t2 - t1)), C = mix(c, d, (t - t2) / (t3 - t2));
          pts.push(mix(mix(A, B, t / t2), mix(B, C, (t - t1) / (t3 - t1)), (t - t1) / (t2 - t1)));
        }
      }
    }
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + dist(pts[i - 1], pts[i]));
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    return { pts, len, total: len[len.length - 1] || 0,
      ax: (Math.min(...xs) + Math.max(...xs)) / 2, ay: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }
  function at(c, u) {
    if (c.pts.length < 2) return c.pts[0];
    const d = u * c.total;
    let lo = 1, hi = c.pts.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (c.len[mid] < d) lo = mid + 1; else hi = mid; }
    return mix(c.pts[lo - 1], c.pts[lo], (d - c.len[lo - 1]) / ((c.len[lo] - c.len[lo - 1]) || 1));
  }

  async function listen() {
    started = true;
    try {
      const fs = await loadFirestore();
      fs.onSnapshot(fs.doc(window._firebase.db, "constellations", "all"),
        (s) => { items = (s.exists() && s.data().items) || {}; cache.clear(); loaded = true; if (root) list(); },
        (e) => { console.error("constellations:", e); items = {}; cache.clear(); started = false; });
    } catch (e) { console.error(e); started = false; }
  }

  // Runs once a frame, before threads and stars are drawn.
  function frame(ts) {
    const fb = window._firebase;
    if (!started && fb && fb.auth && fb.auth.currentUser) listen();
    const byId = new Map();
    for (const s of stars) {
      if (s.type === "bigbang" || s.type === "confession") continue;
      if (s.hx === undefined) { s.hx = s.x; s.hy = s.y; }
      s.x = s.hx; s.y = s.hy; s.cid = undefined;
      byId.set(s.id, s);
    }
    const all = Object.entries(items).filter(([id]) => !draft || id !== draft.id);
    if (draft) all.push([draft.id, draft]);
    const cx = cam.x + canvas.width / 2, cy = cam.y + canvas.height / 2, shown = [];
    for (const [id, it] of all) {
      let c = it === draft ? curve(it.path) : cache.get(id);
      if (!c) cache.set(id, c = curve(it.path));
      const m = it.members.map(q => byId.get(q.starId)).filter(Boolean);
      if (!m.length || !c.pts.length) { if (it === draft) shown.push({ id, c, it, m: [] }); continue; }
      // flat while editing or with reduced motion; otherwise depth grows away from the shape's centre
      const flat = it === draft || binaryReduceMotion;
      const dx = flat ? 0 : cx - c.ax, dy = flat ? 0 : cy - c.ay;
      m.forEach((s, i) => {
        const q = at(c, it.members.find(r => r.starId === s.id).t), l = pxLayerOf(s);
        s.x = q[0] + PX_LAG[l] * dx - pxOX[l];
        s.y = q[1] + PX_LAG[l] * dy - pxOY[l];
        s.cid = id;
        s.ct = it.members.find(r => r.starId === s.id).t;
      });
      shown.push({ id, c, it, m, dx, dy });
    }
    glide(byId, ts);
    for (const { id, c, it, m, dx = 0, dy = 0 } of shown) {   // after gliding, so ends meet the drawn stars exactly
      if (it === draft) guide(c, m, dx, dy);
      pulse(id, c, m, ts);
      if (it === draft) for (const p of pairs(it.path)) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 6 / cam.zoom, 0, Math.PI * 2);
        ctx.lineWidth = 1 / cam.zoom; ctx.strokeStyle = "rgba(226,218,208,0.6)"; ctx.stroke();
      }
    }
  }

  function glide(byId, ts) {
    for (const [id, s] of byId) {                       // joining or leaving is a short glide, never a jump
      const was = seen.get(id), l = pxLayerOf(s);
      if (was && was.cid !== s.cid && !binaryReduceMotion) glides.set(id, { x: was.x, y: was.y, t0: ts });
      const g = glides.get(id);
      if (g) {
        const p = (ts - g.t0) / 900;
        if (p >= 1) glides.delete(id);
        else { const k = motionEase(Math.max(0, p)), from = mix([g.x - pxOX[l], g.y - pxOY[l]], [s.x, s.y], k); s.x = from[0]; s.y = from[1]; }
      }
      if (loaded) seen.set(id, { x: s.x + pxOX[l], y: s.y + pxOY[l], cid: s.cid });
    }
  }

  function guide(c, m) {                                // shaping aid, only while editing
    if (c.pts.length < 2) return;
    ctx.save(); ctx.setLineDash([3 / cam.zoom, 9 / cam.zoom]); ctx.lineWidth = 1 / cam.zoom; ctx.strokeStyle = "rgba(170,160,255,0.35)";
    ctx.beginPath(); c.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); ctx.restore();
  }

  // A small mote carries a silent message star to star. Each star answers softly; at the end the unseen thread glimmers once.
  // All sizes are in screen pixels, so it stays visible at every zoom.
  const runs = new Map(), SPEED = 420, ANSWER = 900, FLASH = 2600, REST = 700;
  const TAIL = 38, WIDE = 2.6, BLUE = "110,175,255";    // streak length and width at its head
  function pulse(id, c, members, ts) {
    if (binaryReduceMotion || members.length < 2 || c.pts.length < 2) return;
    const list = [...members].sort((a, b) => a.ct - b.ct), n = list.length;
    const P = list.map(s => [s.x + pxWx(s), s.y + pxWy(s)]);       // where each star is drawn, parallax included
    const D = [];
    for (let i = 0; i < n - 1; i++) D.push(Math.max(1, dist(P[i], P[i + 1])));
    let r = runs.get(id);
    if (!r || (r.flash && ts >= r.flash + FLASH + REST) || ts - r.last > 2000) runs.set(id, r = { leg: 0, u: 0, last: ts, flash: 0, hit: [ts] });
    let step = SPEED * Math.min(100, ts - r.last) / 1000; r.last = ts;
    while (step > 0 && r.leg < n - 1) {                             // leg + fraction: panning never makes it jump
      const left = (1 - r.u) * D[r.leg];
      if (step < left) { r.u += step / D[r.leg]; step = 0; } else { step -= left; r.leg++; r.u = 0; r.hit[r.leg] = ts; }
    }
    const px = 1 / cam.zoom;
    const col = list.map(s => starColorPalette(s.color || "white")[1]);
    const glow = (sprite, p, rad, a) => { ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sprite, p[0] - rad, p[1] - rad, rad * 2, rad * 2); };
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    P.forEach((p, i) => {                                          // the star listens, then replies: a breath and a faint ripple
      const k = (ts - r.hit[i]) / ANSWER;
      if (!(k >= 0 && k < 1)) return;
      const e = k < 0.18 ? k / 0.18 : Math.pow((1 - k) / 0.82, 2);
      glow(binaryGasSprite(col[i]), p, (14 + 8 * k) * px, 0.6 * e);
      ctx.globalAlpha = 0.28 * (1 - k) * Math.min(1, k * 8); ctx.strokeStyle = "rgb(" + col[i] + ")"; ctx.lineWidth = 0.8 * px;
      ctx.beginPath(); ctx.arc(p[0], p[1], (5 + 19 * k * (2 - k)) * px, 0, Math.PI * 2); ctx.stroke();
    });

    if (r.leg < n - 1) {
      const i = r.leg, p = mix(P[i], P[i + 1], r.u);
      const len = Math.min(TAIL * px, r.u * D[i]);
      if (len > 0.5) {                        // a shooting-star sliver: fine bright tip, tapering away to nothing
        const q = mix(P[i], P[i + 1], r.u - len / D[i]);
        const nx = -(P[i + 1][1] - P[i][1]) / D[i], ny = (P[i + 1][0] - P[i][0]) / D[i];
        const sliver = (w, mid, tip) => {
          const g = ctx.createLinearGradient(q[0], q[1], p[0], p[1]), h = w * px / 2;
          g.addColorStop(0, "rgba(" + BLUE + ",0)"); g.addColorStop(0.65, "rgba(" + BLUE + "," + mid + ")"); g.addColorStop(1, tip);
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(q[0], q[1]);
          ctx.lineTo(p[0] + nx * h, p[1] + ny * h);
          ctx.arc(p[0], p[1], h, Math.atan2(ny, nx), Math.atan2(ny, nx) - Math.PI, true);
          ctx.closePath(); ctx.fill();
        };
        ctx.globalAlpha = 1;
        sliver(WIDE * 3, 0.07, "rgba(" + BLUE + ",0.22)");     // thin blue halo
        sliver(WIDE, 0.55, "rgba(235,246,255,0.98)");          // white-hot core
      }
    } else {
      if (!r.flash) r.flash = ts;
      const k = (ts - r.flash) / FLASH;
      if (k < 1) {                                  // the thread slowly breathes into view, then away
        const fade = Math.pow(Math.sin(Math.PI * k), 2);
        ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.lineJoin = ctx.lineCap = "round"; ctx.strokeStyle = "rgb(" + BLUE + ")";
        ctx.globalAlpha = 0.025 * fade; ctx.lineWidth = 3 * px; ctx.stroke();
        ctx.globalAlpha = 0.11 * fade; ctx.lineWidth = 0.7 * px; ctx.stroke();
      }
    }
    ctx.restore();
  }

  // New stars may not be planted on a path or on a member's empty home spot.
  function blocks(x, y) {
    return stars.some(s => s.cid && Math.hypot(x - s.hx, y - s.hy) < 70) ||
      Object.entries(items).some(([id, it]) => (cache.get(id) || curve(it.path)).pts.some(p => dist(p, [x, y]) < 40));
  }

  async function write(change) {
    const fs = await loadFirestore(), ref = fs.doc(window._firebase.db, "constellations", "all");
    await withTimeout(fs.runTransaction(window._firebase.db, async (tx) => {
      const snap = await tx.get(ref), next = { ...((snap.exists() && snap.data().items) || {}) };
      change(next);
      tx.set(ref, { schema: 1, items: next });
    }), 15000);
  }
  const fail = (m) => Object.assign(new Error(m), { say: m });

  async function save() {
    const d = draft, n = d.members.length, c = curve(d.path);
    if (d.busy) return;
    if (d.members.some((m, i) => i && (m.t - d.members[i - 1].t) * c.total < 69)) return alert("some stars are too close. tap even out, or lengthen the path.");
    if (d.path.length < 4 || c.total < (n - 1) * 70) return alert("draw a longer path for " + n + " stars.");
    const slots = d.members.map(m => at(c, m.t));
    const bin = _binCentre();
    if (c.pts.some(p => dist(p, [bin.x, bin.y]) < BIN_HOLE + 20)) return alert("the path crosses the binary system.");
    if (stars.some(s => !s.cid && s.hx !== undefined && slots.some(q => dist(q, [s.hx, s.hy]) < 70)) &&
        !confirm("a star here will sit close to another star. save anyway?")) return;
    d.busy = true;
    try {
      await write((next) => {
        if ((next[d.id] ? next[d.id].rev : 0) !== d.rev) throw fail("changed elsewhere. cancel and open it again.");
        for (const [id, o] of Object.entries(next)) {
          if (id === d.id) continue;
          if (o.members.some(m => d.members.some(k => k.starId === m.starId))) throw fail("a star already belongs to " + o.name + ".");
          const other = curve(o.path).pts;
          if (c.pts.some(p => other.some(q => dist(p, q) < 80))) throw fail("this path is too close to " + o.name + ".");
        }
        next[d.id] = { name: d.name, description: d.description, members: d.members, path: d.path,
          rev: d.rev + 1, createdAt: d.createdAt || Date.now(), updatedAt: Date.now() };
      });
      leave();
    } catch (e) { d.busy = false; alert(e.say || "couldn't save. your draft is still here."); }
  }

  function stop() { draft = null; grab = null; if (bar) bar.remove(); bar = null; }
  function leave() { if (history.state && history.state.con) history.back(); else { close(); stop(); } }
  window.addEventListener("popstate", () => { close(); stop(); });      // Android Back

  // Edit mode: drag a control point, or slide a star along the path between its neighbours.
  function pick(x, y) {
    const w = screenToWorld(x, y), q = [w.x, w.y], c = curve(draft.path), reach = 28 / cam.zoom;
    let best = null, bd = reach;
    pairs(draft.path).forEach((p, i) => { const d = dist(p, q); if (d < bd) { bd = d; best = { point: i * 2 }; } });
    if (c.pts.length > 1) draft.members.forEach((m, i) => { const d = dist(at(c, m.t), q); if (d < bd - 1) { bd = d; best = { star: i }; } });
    return best;
  }
  function move(x, y) {
    const w = screenToWorld(x, y);
    if (grab.stroke) {
      const p = [w.x, w.y], s = grab.stroke;
      if (!s.length || dist(s[s.length - 1], p) > 4 / cam.zoom) s.push(p);
      if (s.length > 1) draft.path = s.slice(-600).flatMap(q => [Math.round(q[0]), Math.round(q[1])]);
      return;
    }
    if (grab.point !== undefined) { draft.path[grab.point] = Math.round(w.x); draft.path[grab.point + 1] = Math.round(w.y); return; }
    const c = curve(draft.path), m = draft.members, i = grab.star, gap = 70 / c.total;
    let n = 0;
    c.pts.forEach((p, k) => { if (dist(p, [w.x, w.y]) < dist(c.pts[n], [w.x, w.y])) n = k; });
    const lo = i ? m[i - 1].t + gap : 0, hi = i < m.length - 1 ? m[i + 1].t - gap : 1;
    if (lo <= hi) m[i].t = Math.min(hi, Math.max(lo, c.len[n] / c.total));
  }
  function pointer(e) {                                  // runs before the sky's own handlers
    if (!draft) return;
    if (e.touches && e.touches.length > 1) { grab = null; return; }    // a second finger means pinch
    if (e.type === "mousemove" && grab && !e.buttons) grab = null;
    const t = e.touches ? e.touches[0] : e;
    if (e.type === "touchstart" || e.type === "mousedown") { if (e.target !== canvas) return; grab = free ? { stroke: [] } : pick(t.clientX, t.clientY); if (!grab) return;
      if (grab.stroke) move(t.clientX, t.clientY); }
    else if (!grab) return;
    else if (e.type === "touchmove" || e.type === "mousemove") move(t.clientX, t.clientY);
    e.preventDefault(); e.stopPropagation();
    if (grab.stroke && (e.type === "touchend" || e.type === "mouseup")) finish(grab.stroke);
    if (e.type === "touchend" || e.type === "touchcancel" || e.type === "click" || (e.type === "mouseup" && grab.point === undefined && grab.star === undefined)) grab = null;
  }
  for (const n of ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup", "click"])
    window.addEventListener(n, pointer, { capture: true, passive: false });
  function draw() {
    close(); closeControlCentre();
    free = false;
    bar = $el("div", "con-bar");
    const say = () => free ? "draw with one finger. two fingers move the sky." : "tap up to " + draft.members.length + " points, or draw freehand.";
    hint = $el("p", "modal-date", say());
    const mode = btn("draw freehand", () => { free = !free; mode.textContent = free ? "tap points" : "draw freehand"; hint.textContent = say(); });
    bar.append(hint, mode,
      btn("undo point", () => draft.path.splice(-2)), btn("clear", () => draft.path.length = 0),
      btn("even out", () => draft.members.forEach((m, i) => m.t = i / (draft.members.length - 1))),
      btn("cancel", leave), btn("save", save));
    document.body.appendChild(bar);
  }
  function tap(w) {
    if (free) return;
    if (draft.path.length < draft.members.length * 2) draft.path.push(Math.round(w.x), Math.round(w.y));
    else hint.textContent = "one point per star (" + draft.members.length + "). undo, drag a point, or draw freehand.";
  }
  // Turns a finger stroke into a light set of control points (Douglas-Peucker, at most 64).
  function simplify(pts, eps) {
    const a = pts[0], b = pts[pts.length - 1], L = dist(a, b) || 1;
    let far = 0, at_ = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], u = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L)));
      const d = dist(p, mix(a, b, u));
      if (d > far) { far = d; at_ = i; }
    }
    return far > eps ? [...simplify(pts.slice(0, at_ + 1), eps).slice(0, -1), ...simplify(pts.slice(at_), eps)] : [a, b];
  }
  function finish(stroke) {
    if (stroke.length < 2) return;
    let eps = 5 / cam.zoom, out = simplify(stroke, eps);
    while (out.length > 64) out = simplify(stroke, eps *= 1.4);
    draft.path = out.flatMap(p => [Math.round(p[0]), Math.round(p[1])]);
    draft.members.forEach((m, i) => m.t = i / (draft.members.length - 1));
  }

  const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const count_ = (n) => (WORDS[n] || n) + (n === 1 ? " star" : " stars");
  const starOf = (sid) => stars.find(x => x.id === sid);
  const label = (s) => s.title || String(s.memory || "").slice(0, 40) || "unnamed star";
  const nameFor = (sid) => (Object.values(items).find(o => o.members.some(m => m.starId === sid)) || {}).name || "";
  const day = (v) => { const d = v && new Date(v.toMillis ? v.toMillis() : v); return d && !isNaN(d) ? d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : ""; };
  let cur = null, menuOpen = false;

  function sigil(it) {                                   // the constellation's own shape, in miniature
    const c = curve(it.path), ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 40 40"); svg.setAttribute("class", "con-sigil"); svg.setAttribute("aria-hidden", "true");
    if (!c.pts.length) return svg;
    const xs = c.pts.map(p => p[0]), ys = c.pts.map(p => p[1]);
    const k = 30 / Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const P = (p) => [20 + (p[0] - c.ax) * k, 20 + (p[1] - c.ay) * k];
    const node = (tag, attrs) => { const e = document.createElementNS(ns, tag); for (const n in attrs) e.setAttribute(n, attrs[n]); svg.append(e); };
    node("polyline", { points: c.pts.map(p => P(p).join()).join(" ") });
    it.members.forEach(m => { const q = P(at(c, m.t)); node("circle", { cx: q[0], cy: q[1], r: 1.7 }); });
    return svg;
  }
  const clearViews = () => root.querySelectorAll(".modal-media").forEach(m => ChrMedia.clearView(m));

  function shell(title, back) {
    clearViews(); root.replaceChildren();
    const card = $el("div", "modal-card"), top = $el("div", "con-top"), body = $el("div", "con-body");
    if (back) top.append(btn("‹ " + back[0], back[1], "con-link con-back"));
    top.append($el("span", "con-gap"));
    const x = btn("×", leave, "con-link con-x"); x.setAttribute("aria-label", "Close"); top.append(x);
    card.append(top, $el("h2", "con-title", title), body);
    root.append($el("div", "modal-backdrop"), card);
    card.top = top; card.body = body;
    return card;
  }
  function menu(card, groups) {
    const b = btn("manage", () => { menuOpen = !menuOpen; m.hidden = !menuOpen; b.setAttribute("aria-expanded", menuOpen); });
    const m = $el("div", "con-menu"); m.hidden = true; menuOpen = false; b.setAttribute("aria-expanded", "false");
    groups.forEach(g => { const d = $el("div"); g.forEach(([t, fn, cls]) => d.append(btn(t, fn, "con-link " + (cls || "")))); m.append(d); });
    card.top.insertBefore(b, card.top.lastChild); card.append(m);
  }
  const home = () => { cur = null; delete root.dataset.view; list(); };
  const show = (id) => { cur = id; delete root.dataset.view; list(); };

  function row(title, meta, fn, mark) {
    const r = btn("", fn, "con-row"), t = $el("span", "con-text");
    t.append($el("span", "con-name", title)); if (meta) t.append($el("span", "con-meta", meta));
    r.append(mark || $el("span", "con-dot"), t);
    return r;
  }

  function list() {                                      // renders the catalogue, or the open record
    if (root.dataset.view === "edit") return;
    const adding = root.dataset.add;
    if (cur && items[cur] && !adding) return detail(cur);
    cur = null;
    const card = shell(adding ? "Add to a constellation" : "Constellations");
    const all = Object.entries(items).sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0));
    if (!adding) menu(card, [[["new constellation", () => edit(null)]]]);
    card.body.append($el("p", "con-note", !loaded ? "reading the sky…" : adding ? "choose where this star belongs" : all.length ? all.length + (all.length === 1 ? " record" : " records") + " in the archive" : "nothing has been named yet"));
    all.forEach(([id, it]) => card.body.append(row(it.name, [count_(it.members.length), day(it.createdAt)].filter(Boolean).join(", "),
      () => adding ? add(id, adding) : show(id), sigil(it))));
    if (adding || (loaded && !all.length)) card.body.append(btn("begin a new constellation", () => edit(null)));
  }

  function detail(id) {
    const it = items[id], card = shell(it.name, ["catalogue", home]);
    menu(card, [
      [["rename or describe", () => rename(id)], ["reshape connections", () => edit(id)]],
      [["add stars", () => adder(id)], ["remove stars", () => remover(id)]],
      [["new constellation", () => edit(null)], ["delete constellation", () => erase(id), "con-danger"]]
    ]);
    if (it.description) card.body.append($el("p", "con-desc", it.description));
    card.body.append($el("p", "con-note", [count_(it.members.length), day(it.createdAt) && "named " + day(it.createdAt)].filter(Boolean).join(", ")));
    [...it.members].sort((a, b) => a.t - b.t).forEach(m => {
      const s = starOf(m.starId);
      if (!s) return;
      card.body.append(row(label(s), day(s.createdAt), () => openMemoryModal(s, true)));   // the app's own star viewer
    });
  }

  function form(title, id) {
    root.dataset.view = "edit";
    return shell(title, ["back", () => id ? show(id) : home()]);
  }
  function rename(id) {
    const it = items[id], card = form("Rename", id), name = $el("input"), desc = $el("textarea");
    name.maxLength = 60; desc.maxLength = 500; name.value = it.name; desc.value = it.description || ""; desc.placeholder = "description (optional)";
    const ok = btn("save", async () => {
      if (!name.value.trim()) return alert("a name is needed.");
      ok.disabled = true;
      try {
        await write((next) => {
          if (!next[id] || next[id].rev !== it.rev) throw fail("changed elsewhere. open it again.");
          next[id] = { ...next[id], name: name.value.trim(), description: desc.value.trim(), rev: it.rev + 1, updatedAt: Date.now() };
        });
        show(id);
      } catch (e) { ok.disabled = false; alert(e.say || "couldn't save. try again."); }
    });
    card.body.append(name, desc, ok);
  }
  function adder(id) {
    const card = form("Add stars", id), taken = new Set(Object.values(items).flatMap(o => o.members.map(m => m.starId)));
    const free_ = stars.filter(s => s.hx !== undefined && !taken.has(s.id));
    card.body.append($el("p", "con-note", free_.length ? "touch a star to add it to the end of the line" : "every star already belongs somewhere"));
    free_.forEach(s => card.body.append(row(label(s), day(s.createdAt), async () => { if (await add(id, s.id, true)) adder(id); })));
  }
  function remover(id) {
    const it = items[id], card = form("Remove stars", id);
    card.body.append($el("p", "con-note", it.members.length > 2 ? "a removed star returns home. it is not deleted." : "a constellation keeps at least two stars. delete it instead."));
    it.members.forEach(m => {
      const s = starOf(m.starId);
      const r = row(s ? label(s) : "missing star", "remove", async () => {
        if (!confirm("remove this star from " + it.name + "?")) return;
        try {
          await write((next) => {
            const n = next[id];
            if (!n || n.members.length <= 2) throw fail("a constellation keeps at least two stars.");
            next[id] = { ...n, members: n.members.filter(q => q.starId !== m.starId), rev: n.rev + 1, updatedAt: Date.now() };
          });
          items[id] = { ...items[id], members: items[id].members.filter(q => q.starId !== m.starId) };
          remover(id);
        } catch (e) { alert(e.say || "couldn't remove it. try again."); }
      });
      r.disabled = it.members.length <= 2;
      card.body.append(r);
    });
  }
  async function erase(id) {
    if (!confirm("delete " + items[id].name + "? its stars return home.")) return;
    try { await write((next) => delete next[id]); delete items[id]; cache.delete(id); home(); }
    catch (_) { alert("couldn't delete. try again."); }
  }

  // Appends a star as the last member and spaces everyone evenly along the path, lengthening it only if too short.
  let adding_ = false;
  async function add(id, sid, stay) {
    if (adding_) return;
    adding_ = true;
    let ok = false, done = null;
    try {
      await write((next) => {
        const it = next[id];
        if (!it) throw fail("that constellation is gone.");
        if (Object.values(next).some(o => o.members.some(m => m.starId === sid))) throw fail("this star already belongs to a constellation.");
        if (it.members.length >= 30) throw fail("that constellation is full.");
        const ids = [...it.members].sort((a, b) => a.t - b.t).map(m => m.starId).concat(sid);
        const path = it.path.slice(), short = (ids.length - 1) * 72 - curve(path).total;
        if (short > 0) {
          const p = pairs(path), a = p[p.length - 2], b = p[p.length - 1], L = dist(a, b) || 1, ext = Math.max(90, short + 10);
          path.push(Math.round(b[0] + (b[0] - a[0]) / L * ext), Math.round(b[1] + (b[1] - a[1]) / L * ext));
          const pts = curve(path).pts, bin = _binCentre();
          if (pts.some(q => dist(q, [bin.x, bin.y]) < BIN_HOLE + 20) || Object.entries(next).some(([k, o]) => k !== id && curve(o.path).pts.some(q => pts.some(r => dist(q, r) < 80))))
            throw fail("there isn't room at the end of this path. reshape it first.");
        }
        next[id] = done = { ...it, path, members: ids.map((s, i) => ({ starId: s, t: i / (ids.length - 1) })), rev: it.rev + 1, updatedAt: Date.now() };
      });
      ok = true;
      if (stay) { items[id] = done; cache.delete(id); } else leave();
    } catch (e) { alert(e.say || "couldn't add the star. try again."); }
    adding_ = false;
    return ok;
  }

  function edit(id) {
    const it = items[id] || {}, picked = (it.members || []).map(m => m.starId);
    if (!id && root.dataset.add) picked.push(root.dataset.add);
    const card = form(id ? "Reshape" : "A new constellation", id), fields = $el("div", "field-group");
    const name = $el("input"), desc = $el("textarea"), find = $el("input"), count = $el("p", "modal-date"), box = $el("div", "con-stars");
    name.maxLength = 60; desc.maxLength = 500; name.placeholder = "name"; desc.placeholder = "description (optional)"; find.placeholder = "search stars";
    name.value = it.name || ""; desc.value = it.description || "";
    const taken = new Set(Object.entries(items).filter(([k]) => k !== id).flatMap(([, o]) => o.members.map(m => m.starId)));
    const rows = stars.filter(s => s.hx !== undefined && !taken.has(s.id)).map((s) => {
      const row = $el("div", "con-star"), label = s.title || String(s.memory || "").slice(0, 40), more = $el("div");
      const pick = btn("", () => { const i = picked.indexOf(s.id); if (i >= 0) picked.splice(i, 1); else if (picked.length < 30) picked.push(s.id); paint(); }, "con-pick");
      const view = btn("view", () => {
        const open = more.hasChildNodes();
        rows.forEach(r => { ChrMedia.clearView(r.media); r.more.replaceChildren(); });
        if (open) return;
        const media = $el("div", "modal-media"); more.append($el("p", "modal-memory", s.memory), media);
        row.media = media; ChrMedia.renderInto(media, s.media);
      });
      row.append(pick, view, more);
      Object.assign(row, { id: s.id, label, pick, more });
      box.append(row);
      return row;
    });
    function paint() {
      count.textContent = count_(picked.length) + " chosen, joined in the order you touch them";
      rows.forEach(r => { const i = picked.indexOf(r.id); r.pick.textContent = r.label; r.pick.dataset.n = i < 0 ? "·" : i + 1; r.pick.setAttribute("aria-pressed", i >= 0); });
    }
    find.addEventListener("input", () => rows.forEach(r => r.hidden = !r.label.toLowerCase().includes(find.value.toLowerCase())));
    fields.append(name, desc, find);
    card.body.append(fields, count, box, btn("shape it in the sky", () => {
      const ids = picked.filter(p => rows.some(r => r.id === p));
      if (!name.value.trim() || ids.length < 2) return alert("add a name and at least two stars.");
      draft = { id: id || "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), rev: it.rev || 0, createdAt: it.createdAt,
        name: name.value.trim(), description: desc.value.trim(), path: (it.path || []).slice(),
        members: ids.map((s, i) => ({ starId: s, t: i / (ids.length - 1) })) };
      if ((it.members || []).map(m => m.starId).join() === ids.join()) draft.members = it.members.map(m => ({ ...m }));
      draw();
    }));
    paint();
  }
  function open(sid) {
    if (root) return;
    cur = null;
    if (controlCentre) controlCentre.pause();
    history.pushState({ con: 1 }, "");
    root = $el("div", "modal con-modal"); if (typeof sid === "string") root.dataset.add = sid; document.body.appendChild(root); list();
  }
  function close() {
    if (!root) return;
    if (document.querySelector("#memory-modal.over-archive.is-open")) closeMemoryModal();   // Android Back
    clearViews();
    root.remove(); root = null;
    if (controlCentre) controlCentre.resume();
  }
  const api = { frame, blocks, open, tap, nameFor, addStar: (sid) => open(sid), get editing() { return !!draft; } };
  return api;
})();
