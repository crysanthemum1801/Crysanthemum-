/* Chrysanthemum: constellations. One document (constellations/all); star documents are never written. */
"use strict";
window.ChrCon = (function () {
  let items = {}, started = false, draft = null, root = null, bar = null;
  const cache = new Map();                              // id -> sampled curve
  const seen = new Map(), glides = new Map();           // last drawn positions, and stars in flight
  let loaded = false, grab = null, free = false, hint = null;
  const $el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (text, fn, cls) => { const b = $el("button", cls || "btn-binary", text); b.type = "button"; b.addEventListener("click", fn); return b; };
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

  // A cosmic signal: a hairline of light that exists only while energy passes, straight from star to star.
  // Each flight is kept as (leg, fraction), so speed stays even on screen and panning never makes it jump.
  const flights = new Map(), SPEED = 850;
  function pulse(id, c, members, ts) {
    if (members.length < 2 || c.pts.length < 2) return;
    const list = [...members].sort((a, b) => a.ct - b.ct), n = list.length;
    const P = list.map(s => [s.x + pxWx(s), s.y + pxWy(s)]);             // exactly where each star is drawn
    const z = cam.zoom, size = Math.max(1, 0.7 / z);
    const vw = canvas.width / z / 2 + 120, vh = canvas.height / z / 2 + 120;
    const mx = cam.x + canvas.width / 2, my = cam.y + canvas.height / 2;
    if (P.every(p => p[0] < mx - vw) || P.every(p => p[0] > mx + vw) || P.every(p => p[1] < my - vh) || P.every(p => p[1] > my + vh)) return;
    const col = list.map(s => starColorPalette(s.color || "white")[1].split(",").map((v, i) => Math.round(v * 0.45 + [170, 160, 255][i] * 0.55)));

    const D = [], S = [0];                               // drawn length of each leg, and distance to each star
    for (let i = 0; i < n - 1; i++) { D.push(Math.max(1, dist(P[i], P[i + 1]))); S.push(S[i] + D[i]); }
    const L = S[n - 1], mean = L / (n - 1);
    const T = Math.min(2.5 * mean, Math.max(0.8 * mean, 0.75 * L));      // lit length: about 2.5 legs
    const H = T * 0.4;                                   // half the pulse; the last fifth of T is afterglow

    let f = flights.get(id), step;
    if (f) step = SPEED * Math.min(100, Math.max(0, ts - f.t)) / 1000;
    else {                                               // first sight: start each constellation at its own point
      let seed = 0; for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
      flights.set(id, f = { leg: 0, u: 0, over: 0 });
      step = seed % (L + T);
    }
    f.t = ts;
    while (step > 0 && f.leg < n - 1) {
      const left = (1 - f.u) * D[f.leg];
      if (step < left) { f.u += step / D[f.leg]; step = 0; }
      else { step -= left; f.leg++; f.u = 0; }
    }
    f.over += step;                                      // distance travelled beyond the last star
    if (f.over > T + SPEED * 0.7) f.leg = f.u = f.over = 0;
    const front = f.leg < n - 1 ? S[f.leg] + f.u * D[f.leg] : L + f.over;
    const crest = front - H;

    // Light at a distance d behind the leading edge: a symmetric swell (no head, no point) and a short afterglow.
    const light = (d) => {
      if (d <= 0 || d >= T) return [0, 0];
      const p = d < 2 * H ? Math.pow(Math.sin(Math.PI * d / (2 * H)), 2) : 0;
      const after = d > H ? 0.3 * Math.pow((T - d) / (T - H), 2) : 0;
      return [Math.max(p, after), p];
    };
    const rgba = (v, a) => "rgba(" + v.map(Math.round).join(",") + "," + a.toFixed(3) + ")";
    const dot = (sprite, p, r, a) => { if (a > 0.01) { ctx.globalAlpha = Math.min(1, a); ctx.drawImage(sprite, p[0] - r, p[1] - r, r * 2, r * 2); } };

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "butt";
    if (!binaryReduceMotion) for (let i = 0; i < n - 1; i++) {
      const from = Math.max(S[i], front - T), to = Math.min(S[i + 1], front);
      if (to - from < 0.5) continue;
      const u0 = (from - S[i]) / D[i], u1 = (to - S[i]) / D[i];
      const a = mix(P[i], P[i + 1], u0), b = mix(P[i], P[i + 1], u1);
      const aura = ctx.createLinearGradient(a[0], a[1], b[0], b[1]), core = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
      for (let k = 0; k <= 8; k++) {
        const x = from + (to - from) * k / 8, [w, p] = light(front - x), u = (x - S[i]) / D[i];
        const hue = col[i].map((v, j) => v + (col[i + 1][j] - v) * u);
        aura.addColorStop(k / 8, rgba(hue, w));
        core.addColorStop(k / 8, rgba(hue.map(v => v + (255 - v) * p * p), Math.pow(w, 1.4)));
      }
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.globalAlpha = 0.07; ctx.strokeStyle = aura; ctx.lineWidth = 8 * size; ctx.stroke();
      ctx.globalAlpha = 0.18; ctx.lineWidth = 3 * size; ctx.stroke();
      ctx.globalAlpha = 0.95; ctx.strokeStyle = core; ctx.lineWidth = size; ctx.stroke();

      // stardust: still motes beside the strand that glint once the crest has gone by
      const nx = -(P[i + 1][1] - P[i][1]) / D[i], ny = (P[i + 1][0] - P[i][0]) / D[i];
      ctx.fillStyle = "rgb(" + col[i].join(",") + ")";
      for (let k = 0; k < 5; k++) {
        const u = (k + ((i * 7 + k * 5) % 9) / 9) / 5, age = (crest - S[i] - u * D[i]) / (T - H);
        if (age <= 0 || age >= 1) continue;
        const p = mix(P[i], P[i + 1], u), off = (((i * 37 + k * 17) % 11) - 5) * size;
        ctx.globalAlpha = 0.6 * Math.sin(Math.PI * age);
        ctx.fillRect(p[0] + nx * off, p[1] + ny * off, 1.2 * size, 1.2 * size);
      }
    }
    list.forEach((star, i) => {                          // the star receives the energy, then sends it on
      const age = (crest - S[i]) / SPEED * 1000;
      if (age < -60 || age > 600) return;
      const e = age < 60 ? (age + 60) / 120 : 1 - (age - 60) / 540, hue = col[i].join(",");
      dot(binaryGasSprite(hue), P[i], (15 + 8 * e) * size, e * e * 0.95);
      dot(binaryGrainSprite(hue), P[i], 6 * size, e * e * 0.6);
      const q = age / 450;
      if (binaryReduceMotion || q < 0 || q >= 1) return;
      ctx.globalAlpha = 0.4 * (1 - q) * (1 - q); ctx.strokeStyle = "rgb(" + hue + ")"; ctx.lineWidth = 0.8 * size;
      ctx.beginPath(); ctx.arc(P[i][0], P[i][1], (5 + 17 * q * (2 - q)) * size, 0, Math.PI * 2); ctx.stroke();
    });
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

  function shell(title) {
    root.replaceChildren();
    const card = $el("div", "modal-card");
    const x = btn("×", leave, "modal-close"); x.setAttribute("aria-label", "Close");
    card.append(x, $el("h2", "modal-title", title));
    root.append($el("div", "modal-backdrop"), card);
    return card;
  }
  function preview(it) {
    const c = curve(it.path), xs = c.pts.map(p => p[0]), ys = c.pts.map(p => p[1]);
    const x = Math.min(...xs) - 30, y = Math.min(...ys) - 30, w = Math.max(...xs) - x + 30, h = Math.max(...ys) - y + 30;
    const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", [x, y, w, h].join(" ")); svg.setAttribute("class", "con-preview");
    for (const m of it.members) {
      const p = at(c, m.t), dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", p[0]); dot.setAttribute("cy", p[1]); dot.setAttribute("r", Math.max(w, h * 4) / 110);
      svg.appendChild(dot);
    }
    return svg;
  }
  function list() {
    if (root.dataset.view === "edit") return;
    const card = shell("Constellations");
    card.append(btn("new constellation", () => edit(null)));
    for (const [id, it] of Object.entries(items)) {
      const row = $el("div", "con-row");
      row.append(preview(it), $el("p", "modal-memory", it.name), $el("p", "modal-date", it.members.length + " stars · " + it.description),
        btn("edit", () => edit(id)), btn("delete", async () => {
          if (!confirm("delete " + it.name + "? its stars return home.")) return;
          try { await write((next) => delete next[id]); } catch (_) { alert("couldn't delete. try again."); }
        }));
      card.append(row);
    }
  }
  function edit(id) {
    const it = items[id] || {}, picked = (it.members || []).map(m => m.starId);
    root.dataset.view = "edit";
    const card = shell(id ? "edit constellation" : "new constellation"), form = $el("div", "field-group");
    const name = $el("input"), desc = $el("textarea"), find = $el("input"), count = $el("p", "modal-date"), box = $el("div", "con-stars");
    name.maxLength = 60; desc.maxLength = 500; name.placeholder = "name"; desc.placeholder = "description (optional)"; find.placeholder = "search stars";
    name.value = it.name || ""; desc.value = it.description || "";
    const taken = new Set(Object.entries(items).filter(([k]) => k !== id).flatMap(([, o]) => o.members.map(m => m.starId)));
    const rows = stars.filter(s => s.hx !== undefined && !taken.has(s.id)).map((s) => {
      const row = $el("div", "con-row"), label = s.title || String(s.memory || "").slice(0, 40), more = $el("div");
      const pick = btn("", () => { const i = picked.indexOf(s.id); if (i >= 0) picked.splice(i, 1); else if (picked.length < 30) picked.push(s.id); paint(); });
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
      count.textContent = picked.length + " chosen (order follows your taps)";
      rows.forEach(r => { const i = picked.indexOf(r.id); r.pick.textContent = (i < 0 ? "" : (i + 1) + ". ") + r.label; });
    }
    find.addEventListener("input", () => rows.forEach(r => r.hidden = !r.label.toLowerCase().includes(find.value.toLowerCase())));
    form.append(name, desc, find);
    card.append(form, count, box, btn("shape it in the sky", () => {
      const ids = picked.filter(p => rows.some(r => r.id === p));
      if (!name.value.trim() || ids.length < 2) return alert("add a name and at least two stars.");
      draft = { id: id || "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), rev: it.rev || 0, createdAt: it.createdAt,
        name: name.value.trim(), description: desc.value.trim(), path: (it.path || []).slice(),
        members: ids.map((s, i) => ({ starId: s, t: i / (ids.length - 1) })) };
      if ((it.members || []).map(m => m.starId).join() === ids.join()) draft.members = it.members.map(m => ({ ...m }));
      draw();
    }), btn("back", () => { ChrMedia.clearView(box); delete root.dataset.view; list(); }));
    paint();
  }
  function open() {
    if (root) return;
    if (controlCentre) controlCentre.pause();
    history.pushState({ con: 1 }, "");
    root = $el("div", "modal con-modal"); document.body.appendChild(root); list();
  }
  function close() {
    if (!root) return;
    ChrMedia.clearView(root.querySelector(".con-stars"));
    root.remove(); root = null;
    if (controlCentre) controlCentre.resume();
  }
  return { frame, blocks, open, tap, get editing() { return !!draft; } };
})();
