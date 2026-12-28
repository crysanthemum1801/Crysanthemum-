/* Chrysanthemum: constellations. One document (constellations/all); star documents are never written. */
"use strict";
window.ChrCon = (function () {
  let items = {}, started = false, draft = null, root = null, bar = null;
  const cache = new Map();                              // id -> sampled curve
  const seen = new Map(), glides = new Map();           // last drawn positions, and stars in flight
  let loaded = false, grab = null;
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
        for (let s = 1; s <= 24; s++) {
          const t = t1 + (t2 - t1) * s / 24;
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
    const d = u * c.total;
    let i = 1;
    while (i < c.pts.length - 1 && c.len[i] < d) i++;
    return c.pts.length < 2 ? c.pts[0] : mix(c.pts[i - 1], c.pts[i], (d - c.len[i - 1]) / ((c.len[i] - c.len[i - 1]) || 1));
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
    const cx = cam.x + canvas.width / 2, cy = cam.y + canvas.height / 2;
    for (const [id, it] of all) {
      let c = it === draft ? curve(it.path) : cache.get(id);
      if (!c) cache.set(id, c = curve(it.path));
      const m = it.members.map(q => byId.get(q.starId)).filter(Boolean);
      if (!m.length || !c.pts.length) { if (it === draft) line(c, [], 0, 0, ts); continue; }
      // flat while editing or with reduced motion; otherwise depth grows away from the shape's centre
      const flat = it === draft || binaryReduceMotion;
      const dx = flat ? 0 : cx - c.ax, dy = flat ? 0 : cy - c.ay;
      const lags = m.map(s => PX_LAG[pxLayerOf(s)]);
      m.forEach((s, i) => {
        const q = at(c, it.members.find(r => r.starId === s.id).t), l = pxLayerOf(s);
        s.x = q[0] + PX_LAG[l] * dx - pxOX[l];
        s.y = q[1] + PX_LAG[l] * dy - pxOY[l];
        s.cid = id;
      });
      line(c, lags, dx, dy, ts);
      if (it === draft) for (const p of pairs(it.path)) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 6 / cam.zoom, 0, Math.PI * 2);
        ctx.lineWidth = 1 / cam.zoom; ctx.strokeStyle = "rgba(226,218,208,0.6)"; ctx.stroke();
      }
    }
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

  function line(c, lags, dx, dy, ts) {
    if (c.pts.length < 2) {
      if (c.pts.length) { const s = 14 / cam.zoom; ctx.drawImage(binaryGrainSprite("236,228,218"), c.pts[0][0] - s / 2, c.pts[0][1] - s / 2, s, s); }
      return;
    }
    const n = lags.length;
    const point = (u) => {                              // lag is interpolated between neighbouring stars
      const k = u * Math.max(0, n - 1), i = Math.floor(k), a = lags[i] || 0, b = lags[Math.min(n - 1, i + 1)] || 0;
      const l = a + (b - a) * (k - i), p = at(c, u);
      return [p[0] + l * dx, p[1] + l * dy];
    };
    const P = []; for (let i = 0; i <= 64; i++) P.push(point(i / 64));
    const vw = canvas.width / cam.zoom / 2 + 40, vh = canvas.height / cam.zoom / 2 + 40;
    const mx = cam.x + canvas.width / 2, my = cam.y + canvas.height / 2;
    if (P.every(p => p[0] < mx - vw) || P.every(p => p[0] > mx + vw) || P.every(p => p[1] < my - vh) || P.every(p => p[1] > my + vh)) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter"; ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(226,218,208,0.2)";
    ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.lineWidth = Math.max(4, 3.6 / cam.zoom); ctx.globalAlpha = 0.28; ctx.stroke();
    ctx.lineWidth = Math.max(0.8, 0.9 / cam.zoom); ctx.globalAlpha = 1; ctx.stroke();
    const u = (ts / 9000) % 1.3;                        // first to last, then a short rest
    if (u <= 1 && !binaryReduceMotion) {
      const p = point(u), g = Math.max(1, 0.6 / cam.zoom), s = Math.sin(u * Math.PI);
      ctx.globalAlpha = 0.18 * s; ctx.drawImage(binaryGasSprite("232,224,214"), p[0] - 7 * g, p[1] - 7 * g, 14 * g, 14 * g);
      ctx.globalAlpha = 0.7 * s; ctx.drawImage(binaryGrainSprite("236,228,218"), p[0] - 2.2 * g, p[1] - 2.2 * g, 4.4 * g, 4.4 * g);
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
    const t = e.touches ? e.touches[0] : e;
    if (e.type === "touchstart" || e.type === "mousedown") { if (e.target !== canvas) return; grab = pick(t.clientX, t.clientY); if (!grab) return; }
    else if (!grab) return;
    else if (e.type === "touchmove" || e.type === "mousemove") move(t.clientX, t.clientY);
    e.preventDefault(); e.stopPropagation();
    if (e.type === "touchend" || e.type === "touchcancel" || e.type === "click" || (e.type === "mouseup" && grab.point === undefined && grab.star === undefined)) grab = null;
  }
  for (const n of ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup", "click"])
    window.addEventListener(n, pointer, { capture: true, passive: false });
  function draw() {
    close(); closeControlCentre();
    bar = $el("div", "con-bar");
    bar.append($el("span", "modal-date", "tap the sky to shape it (up to 12 points)"),
      btn("undo point", () => draft.path.splice(-2)), btn("clear", () => draft.path.length = 0),
      btn("even out", () => draft.members.forEach((m, i) => m.t = i / (draft.members.length - 1))),
      btn("cancel", leave), btn("save", save));
    document.body.appendChild(bar);
  }
  function tap(w) { if (draft.path.length < 24) draft.path.push(Math.round(w.x), Math.round(w.y)); }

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
    const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), l = document.createElementNS(ns, "polyline");
    svg.setAttribute("viewBox", [x, y, w, h].join(" ")); svg.setAttribute("class", "con-preview");
    l.setAttribute("points", c.pts.join(" ")); svg.appendChild(l);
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
