/* Chrysanthemum — Observatory: Journey mode.
   Reads the existing star data and drives the existing camera and memory modal. Writes nothing. */
(function () {
  "use strict";
  var MIN = 7, Z = 0.9, TAU = Math.PI * 2, ORBIT = 58, EMERGE = 950, ENTER = 1200, N = 40;
  var J = null, token = 0, timers = [], E = null, glow, mist;
  var ui, bar, end;

  function el(tag, cls, text, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function button(parent, text, cls, fn) {
    var b = el("button", cls, text, parent);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }

  // ── Selection ──
  function eligible() {
    return stars.filter(function (s) { return s.type === "memory" && s.id && Number.isFinite(s.x) && Number.isFinite(s.y); });
  }
  function time(s) {
    var t = s.timestamp;
    return t && t.toMillis ? t.toMillis() : Number(t) || 0;
  }
  function byTime(a, b) { return time(a) - time(b); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.random() * (i + 1) | 0, t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function groups(namesOf) {
    var m = new Map();
    eligible().forEach(function (s) {
      namesOf(s).forEach(function (n) {
        if (!m.has(n)) m.set(n, []);
        if (m.get(n).indexOf(s) < 0) m.get(n).push(s);
      });
    });
    return m;
  }
  // Favourites and tags live in the chronicle collection, one document per star id
  var notes = new Map(), listening = false;
  function listen() {
    var fb = window._firebase;
    if (listening || !fb) return;
    listening = true;
    fb.onSnapshot(fb.collection(fb.db, "chronicle"), function (snap) {
      notes = new Map();
      snap.forEach(function (d) { notes.set(d.id, d.data()); });
      if (ui.querySelector(".obs-dial")) home();
    }, function (e) { console.warn("chronicle:", e); listening = false; });
  }
  function isFav(s) { return (notes.get(s.id) || {}).fav === true; }
  function constellations() {
    var byId = new Map(eligible().map(function (s) { return [s.id, s]; }));
    return (window.ChrCon ? ChrCon.list() : []).map(function (c) {
      return { name: c.name, list: c.ids.map(function (id) { return byId.get(id); }).filter(Boolean) };
    }).filter(function (c) { return c.list.length; });
  }
  function tags() {
    var m = new Map();
    eligible().forEach(function (s) {
      new Set((notes.get(s.id) || {}).tags || []).forEach(function (t) {
        if (!m.has(t)) m.set(t, []);
        m.get(t).push(s);
      });
    });
    return Array.from(m, function (e) { return { name: e[0], list: e[1] }; });
  }
  function random() {   // a new length (7 … all) and a new order every time
    var all = shuffle(eligible());
    var n = all.length <= MIN ? all.length : MIN + Math.floor(Math.random() * (all.length - MIN + 1));
    return all.slice(0, n);
  }

  // ── Observatory interface ──
  function build() {
    if (ui) return;
    ui = el("div", "", "", document.body); ui.id = "obs";
    ui.setAttribute("role", "dialog"); ui.setAttribute("aria-label", "Observatory");
    bar = el("div", "", "", document.body); bar.id = "obs-bar";
    bar.prev = button(bar, "←", "", function () { step(-1); }); bar.prev.setAttribute("aria-label", "Previous star");
    bar.mid = button(bar, "", "obs-progress", function () { if (J && E && E.mode === "rest" && !memModalOpen) show(J.star); });
    bar.next = button(bar, "→", "", function () { step(1); }); bar.next.setAttribute("aria-label", "Next star");
    button(bar, "×", "", exit).setAttribute("aria-label", "Leave journey");
    end = el("div", "", "", document.body); end.id = "obs-end";
    el("h3", "", "Your voyage is complete", end);
    button(end, "Travel it again", "", function () { end.classList.remove("on"); bar.classList.add("on"); E = null; go(0); });
    button(end, "Return to the universe", "", exit);
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { if (J) exit(); else ui.classList.remove("on"); }
      else if (J && !end.classList.contains("on") && (e.key === "ArrowRight" || e.key === "ArrowLeft")) step(e.key === "ArrowRight" ? 1 : -1);
    });
    window.addEventListener("resize", function () { if (J && J.star && E && E.mode !== "emerge") aim(J.star); });
  }
  function head(line) {
    ui.textContent = "";
    el("h2", "", "Observatory", ui);
    el("p", "", line, ui);
  }
  function home() {
    head(eligible().length ? "Where shall we wander?" : "Plant a memory to begin a journey.");
    var dial = el("div", "obs-dial", "", ui), n = eligible().length;
    var favs = eligible().filter(function (s) { return isFav(s); }).sort(byTime);
    var con = constellations(), tg = tags();
    [["Random", n, function () { start(random()); }],
     ["Timeline", n, function () { start(eligible().sort(byTime)); }],
     ["Favourites", favs.length, function () { start(favs); }],
     ["Constellations", con.length, function () { choose("Choose a constellation", con, function (l) { return l; }); }],
     ["Tags", tg.length, function () { choose("Choose a tag", tg, function (l) { return l.sort(byTime); }); }]
    ].forEach(function (c, i) {
      var a = i / 5 * TAU - TAU / 4;
      var b = button(dial, "", "obs-lens", c[2]);
      el("i", "", "", b); el("span", "", c[0], b);
      b.disabled = !c[1];
      if (!c[1]) b.title = "None yet";
      b.style.left = 50 + 36 * Math.cos(a) + "%"; b.style.top = 50 + 36 * Math.sin(a) + "%";
    });
    button(ui, "Close", "obs-back", function () { ui.classList.remove("on"); });
  }
  function choose(title, map, order) {
    head(title);
    var box = el("div", "obs-names", "", ui);
    map.forEach(function (c) { button(box, c.name, "", function () { start(order(c.list.slice())); }); });
    button(ui, "Back", "obs-back", home);
  }

  // ── Journey ──
  function later(ms, fn) {
    var t = token;
    timers.push(setTimeout(function () { if (t === token && J) fn(); }, ms));
  }
  function cancel() { token++; timers.forEach(clearTimeout); timers = []; }
  function modal() { return document.getElementById("memory-modal"); }
  function find(id) { return stars.find(function (s) { return s.id === id; }); }
  function start(list) {
    if (J || !list.length) return;
    J = { ids: list.map(function (s) { return s.id; }), i: 0, star: null, home: null };
    E = null;
    ui.classList.remove("on");
    bar.classList.add("on");
    canvas.style.pointerEvents = "none";
    modal().classList.add("in-journey");
    closeControlCentre();
    cancel();
    var tries = 0;
    (function wait() {
      if (ccPhase !== "closed" && tries++ < 40) return later(80, wait);
      if (ccPhase !== "closed") finishControlCentreClose();
      J.home = { x: cam.x + canvas.width / 2, y: cam.y + canvas.height / 2, z: cam.zoom };
      go(0);
    })();
    label();
  }
  function label() {
    bar.mid.textContent = (J.i + 1) + " of " + J.ids.length;
    bar.prev.disabled = J.i === 0;
  }
  function step(d) {
    if (!J || !J.home || J.i + d < 0) return;
    if (J.i + d >= J.ids.length) return finish();
    go(J.i + d);
  }
  // momentum: gathers speed, then takes longer to settle than it took to leave
  function ease(p) { p = Math.pow(p, 0.85); return p * p * p * (p * (p * 6 - 15) + 10); }
  function smooth(p) { p = Math.max(0, Math.min(1, p)); return p * p * (3 - 2 * p); }
  function offset() {   // where the star rests relative to screen centre, leaving room for the card
    var W = canvas.width, H = canvas.height, side = W >= 760 && W > H;
    return { x: side ? -0.22 * W : 0, y: side ? 0 : -0.27 * H };
  }
  function travel(x, y, z) {
    camRestore = null; glide = null;
    var d = Math.hypot(x - cam.x - canvas.width / 2, y - cam.y - canvas.height / 2) * z;
    if (!camGoTo(x, y, z)) return 0;
    camAnim.dur = Math.max(1800, Math.min(3800, 1800 + d * 0.5));
    camAnim.ease = ease;
    return camAnim.dur;
  }
  function aim(star) {
    var z = clampZoom(Z), o = offset(), W = canvas.width, H = canvas.height;
    // Measured from where the star is drawn now, so it also holds for stars resting on a constellation line
    var l = pxLayerOf(star), L = binaryReduceMotion ? 0 : PX_LAG[l];
    var kx = star.x + pxOX[l] - L * (cam.x + W / 2), ky = star.y + pxOY[l] - L * (cam.y + H / 2);
    return travel((kx - o.x / z) / (1 - L), (ky - o.y / z) / (1 - L), z);
  }
  function go(i) {
    cancel();
    var open = memModalOpen;
    closeMemoryModal();
    glowReleaseAll();
    end.classList.remove("on");
    J.i = i; label();
    var now = performance.now(), wait = open ? 300 : 0;
    // leave the star first; a tap while already leaving keeps the same motion going
    if (E && (E.mode === "enter" || E.mode === "rest")) { E.mode = "emerge"; E.t0 = now + wait; }
    if (E && E.mode === "emerge") wait = Math.max(0, E.t0 + EMERGE - now);
    later(wait, launch);
  }
  function launch() {
    var star = find(J.ids[J.i]);
    if (!star) {   // removed since the journey was built
      J.ids.splice(J.i, 1);
      if (!J.ids.length) return exit();
      return J.i < J.ids.length ? go(J.i) : finish();
    }
    var now = performance.now(), W = canvas.width, H = canvas.height;
    var from = E ? { x: E.x, y: E.y } : { x: W / 2, y: H * 0.72 };
    var o = offset();
    J.star = star;
    var dur = aim(star) || 1400;
    var to = { x: W / 2 + o.x, y: H / 2 + o.y };
    var s = screen(star), vx = s.x - to.x, vy = s.y - to.y;   // direction the sky will carry us
    var len = Math.hypot(vx, vy) || 1;
    if (!E) E = { x: from.x, y: from.y, born: now, fade: 0, trail: [] };
    E.mode = "travel"; E.t0 = now; E.dur = dur; E.from = from; E.to = to; E.star = star;
    E.dx = vx / len; E.dy = vy / len;
    later(dur, function () { E.mode = "enter"; E.t0 = performance.now(); });
    later(dur + ENTER * 0.8, function () { glowTo(star, 1, performance.now()); haptic(8); });
    later(dur + ENTER + 500, function () { E.mode = "rest"; show(star); });
  }
  function show(star) { openMemoryModal(find(star.id) || star); }
  function finish() {
    cancel();
    closeMemoryModal();
    glowReleaseAll();
    bar.classList.remove("on");
    if (E) E.fade = performance.now();
    later(900, function () { end.classList.add("on"); });
  }
  function exit() {
    if (!J) return;
    var back = J.home;
    cancel();
    J = null;
    closeMemoryModal();
    glowReleaseAll();
    if (E && !E.fade) E.fade = performance.now();
    bar.classList.remove("on"); end.classList.remove("on");
    canvas.style.pointerEvents = "";
    // the class stays until the card has faded, so it does not jump sideways
    timers.push(setTimeout(function () { modal().classList.remove("in-journey"); }, 500));
    if (ccPhase !== "closed") closeControlCentre();
    if (back) travel(back.x, back.y, back.z);
  }

  // ── The travelling light: painted by the universe's own render loop ──
  function screen(star) {
    var x = star.x, y = star.y, l = pxLayerOf(star);
    if (star.type !== "memory") { var p = binaryVisualPos(star); x = p.x; y = p.y; }
    return {
      x: (x + pxOX[l] - cam.x - canvas.width / 2) * cam.zoom + canvas.width / 2,
      y: (y + pxOY[l] - cam.y - canvas.height / 2) * cam.zoom + canvas.height / 2
    };
  }
  function sprite(rgb) {
    var c = el("canvas"); c.width = c.height = 64;
    var g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(" + rgb + ",1)"); gr.addColorStop(0.35, "rgba(" + rgb + ",.35)"); gr.addColorStop(1, "rgba(" + rgb + ",0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return c;
  }
  function dot(c, img, x, y, r, a) {
    if (a <= 0 || r <= 0) return;
    c.globalAlpha = Math.min(1, a);
    c.drawImage(img, x - r, y - r, r * 2, r * 2);
  }
  function draw(c, now) {
    if (!E) return;
    var alive = E.fade ? 1 - (now - E.fade) / 800 : 1;
    if (alive <= 0) { E = null; return; }
    if (!glow) { glow = sprite("255,243,216"); mist = sprite("150,165,235"); }
    var t = now / 1000, s = screen(find(E.star.id) || E.star), q, r, a, x = s.x, y = s.y, size = 1, lit = 0;
    if (E.mode === "travel") {
      q = Math.max(0, Math.min(1, (now - E.t0) / E.dur));
      var e = ease(q), swell = Math.sin(Math.PI * q), lead = swell * Math.min(canvas.width, canvas.height) * 0.16;
      var side = swell * (46 * Math.sin(q * 9) + 9 * Math.sin(t * 8));
      var fx = E.from.x + (E.to.x - E.from.x) * e + E.dx * lead - E.dy * side;
      var fy = E.from.y + (E.to.y - E.from.y) * e + E.dy * lead + E.dx * side;
      var k = smooth((q - 0.65) / 0.35);   // home in on the star's real position
      x = fx + (s.x + Math.cos(2.5) * ORBIT - fx) * k;
      y = fy + (s.y + Math.sin(2.5) * ORBIT - fy) * k;
    } else if (E.mode === "enter" || E.mode === "rest") {   // spiral in, then light the star
      q = E.mode === "rest" ? 1 : Math.min(1, (now - E.t0) / ENTER);
      a = 2.5 + smooth(q) * 7.5; r = ORBIT * (1 - q * q);
      x += Math.cos(a) * r; y += Math.sin(a) * r;
      size = 1 - smooth((q - 0.6) / 0.4);
      lit = smooth((q - 0.65) / 0.35);
    } else {   // emerge
      q = Math.max(0, Math.min(1, (now - E.t0) / EMERGE));
      a = 2.5 + smooth(q) * 5; r = ORBIT * smooth(q);
      x += Math.cos(a) * r; y += Math.sin(a) * r;
      size = smooth(q / 0.4);
      lit = 1 - smooth(q / 0.7);
    }
    E.x = x; E.y = y;
    alive *= smooth((now - E.born) / 500);
    // trail points are held in the sky, so the camera's own speed stretches them out behind
    var cx = canvas.width / 2, cy = canvas.height / 2, ox = cam.x + cx, oy = cam.y + cy, z = cam.zoom;
    if (size > 0.05) E.trail.push({ x: ox + (x - cx) / z, y: oy + (y - cy) / z, t: now });
    while (E.trail.length > N || (E.trail.length && now - E.trail[0].t > 650)) E.trail.shift();
    c.save();
    c.globalCompositeOperation = "lighter";
    var px = x, py = y;
    for (var i = E.trail.length - 1; i >= 0; i--) {
      var p = E.trail[i], age = (now - p.t) / 650;
      var tx = (p.x - ox) * z + cx + Math.sin(t * 9 - age * 11) * 7 * age, ty = (p.y - oy) * z + cy + Math.cos(t * 7 - age * 9) * 7 * age;
      var gap = Math.hypot(tx - px, ty - py), fill = Math.min(5, Math.floor(gap / 5));
      for (var f = 0; f <= fill; f++) {   // close the gaps when moving fast
        var m = (f + 1) / (fill + 1);
        dot(c, mist, px + (tx - px) * m, py + (ty - py) * m, 11 * (1 - age), 0.34 * (1 - age) * alive);
      }
      px = tx; py = ty;
    }
    var beat = 1 + 0.12 * Math.sin(t * 5);
    dot(c, mist, x, y, 38 * size * beat, 0.5 * alive);
    dot(c, glow, x, y, 15 * size * beat, alive);
    dot(c, glow, x, y, 6 * size, alive);
    for (var w = 0; w < 2; w++) {   // two small wisps circling the core
      var wa = t * (3.4 + w) + w * 3;
      dot(c, glow, x + Math.cos(wa) * 15 * size, y + Math.sin(wa * 1.3) * 10 * size, 4 * size, 0.8 * alive);
    }
    if (lit > 0) {   // the light now lives inside the star
      var breathe = 1 + 0.08 * Math.sin(t * 2), flare = E.mode === "enter" ? Math.sin(Math.PI * lit) : 0;
      dot(c, mist, s.x, s.y, (66 + 40 * flare) * breathe, 0.6 * lit * alive);
      dot(c, glow, s.x, s.y, (26 + 24 * flare) * breathe, 0.75 * lit * alive);
    }
    c.restore();
  }

  window.ChrJourney = {
    get active() { return !!J; },
    draw: draw,
    open: function () { if (J) return; build(); listen(); home(); ui.classList.add("on"); }
  };
})();
