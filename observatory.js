/* Chrysanthemum — Observatory: Journey mode.
   Reads the existing star data and drives the existing camera and memory modal. Writes nothing. */
(function () {
  "use strict";
  var MIN = 7, Z = 0.9, TAU = Math.PI * 2;
  var short = true, last = new Set(), J = null, token = 0, timers = [], raf = 0;
  var ui, bar, end, pc, px, glow;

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
  function spread(list) {   // short voyage: evenly spaced, order preserved
    if (!short || list.length <= MIN) return list;
    return Array.from({ length: MIN }, function (_, i) { return list[Math.round(i * (list.length - 1) / (MIN - 1))]; });
  }
  function random() {
    var all = shuffle(eligible());
    all.sort(function (a, b) { return last.has(a.id) - last.has(b.id); });   // unseen first
    var pick = shuffle(short ? all.slice(0, MIN) : all);
    last = new Set(pick.map(function (s) { return s.id; }));
    return pick;
  }

  // ── Observatory interface ──
  function build() {
    if (ui) return;
    ui = el("div", "", "", document.body); ui.id = "obs";
    ui.setAttribute("role", "dialog"); ui.setAttribute("aria-label", "Observatory");
    bar = el("div", "", "", document.body); bar.id = "obs-bar";
    bar.prev = button(bar, "←", "", function () { step(-1); }); bar.prev.setAttribute("aria-label", "Previous star");
    bar.mid = button(bar, "", "obs-progress", function () { if (J && J.arrived && !memModalOpen) show(J.star); });
    bar.next = button(bar, "→", "", function () { step(1); }); bar.next.setAttribute("aria-label", "Next star");
    button(bar, "×", "", exit).setAttribute("aria-label", "Leave journey");
    end = el("div", "", "", document.body); end.id = "obs-end";
    el("h3", "", "Your voyage is complete", end);
    button(end, "Travel it again", "", function () { end.classList.remove("on"); bar.classList.add("on"); go(0); });
    button(end, "Return to the universe", "", exit);
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { if (J) exit(); else ui.classList.remove("on"); }
      else if (J && !end.classList.contains("on") && (e.key === "ArrowRight" || e.key === "ArrowLeft")) step(e.key === "ArrowRight" ? 1 : -1);
    });
    window.addEventListener("resize", function () { if (J && J.star) aim(J.star); });
  }
  function head(line) {
    ui.textContent = "";
    el("h2", "", "Observatory", ui);
    el("p", "", line, ui);
  }
  function home() {
    head(eligible().length ? "Journey: how shall we wander?" : "Plant a memory to begin a journey.");
    var dial = el("div", "obs-dial", "", ui), n = eligible().length;
    var favs = eligible().filter(function (s) { return isFav(s); }).sort(byTime);
    var con = constellations(), tg = tags();
    [["✧", "Random", n, function () { start(random()); }],
     ["☽", "Timeline", n, function () { start(spread(eligible().sort(byTime))); }],
     ["♡", "Favourite", favs.length, function () { start(spread(favs)); }],
     ["⋰", "Constellation", con.length, function () { choose("Choose a constellation", con, function (l) { return l; }); }],
     ["⌖", "Tag", tg.length, function () { choose("Choose a tag", tg, function (l) { return spread(l.sort(byTime)); }); }]
    ].forEach(function (c, i) {
      var a = i / 5 * TAU - TAU / 4;
      var b = button(dial, "", "obs-lens", c[3]);
      el("i", "", c[0], b); b.appendChild(document.createTextNode(c[1]));
      b.disabled = !c[2];
      if (!c[2]) b.title = "None yet";
      b.style.left = 50 + 36 * Math.cos(a) + "%"; b.style.top = 50 + 36 * Math.sin(a) + "%";
    });
    var len = button(dial, "", "obs-length", function () { short = !short; label(); });
    function label() { len.textContent = short ? "seven stars" : "every star"; len.setAttribute("aria-label", "Journey length: " + len.textContent + ". Tap to change."); }
    label();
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
  function start(list) {
    if (J || !list.length) return;
    J = { ids: list.map(function (s) { return s.id; }), i: 0, star: null, arrived: false, from: null, t0: 0, dur: 0, at: 0, home: null };
    ui.classList.remove("on");
    bar.classList.add("on");
    canvas.style.pointerEvents = "none";
    document.getElementById("memory-modal").classList.add("in-journey");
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
  var ease = function (p) { return p * p * p * (p * (p * 6 - 15) + 10); };   // gentle start and landing
  function travel(x, y, z) {
    camRestore = null; glide = null;
    var W = canvas.width, H = canvas.height, d = Math.hypot(x - cam.x - W / 2, y - cam.y - H / 2) * z;
    if (binaryReduceMotion) { cam.zoom = z; cam.x = x - W / 2; cam.y = y - H / 2; camAnim = null; return 0; }
    if (!camGoTo(x, y, z)) return 0;
    camAnim.dur = Math.max(1200, Math.min(3000, 1200 + d * 0.4));
    camAnim.ease = ease;
    return camAnim.dur;
  }
  function aim(star) {
    var W = canvas.width, H = canvas.height, z = clampZoom(Z);
    var side = W >= 760 && W > H;   // leave room for the memory card
    // Measured from where the star is drawn now, so it also holds for stars resting on a constellation line
    var l = pxLayerOf(star), L = binaryReduceMotion ? 0 : PX_LAG[l];
    var kx = star.x + pxOX[l] - L * (cam.x + W / 2), ky = star.y + pxOY[l] - L * (cam.y + H / 2);
    return travel((kx - (side ? -0.22 * W : 0) / z) / (1 - L), (ky - (side ? 0 : -0.27 * H) / z) / (1 - L), z);
  }
  function go(i) {
    cancel();
    var wait = memModalOpen || J.star ? 360 : 0;
    closeMemoryModal();
    glowReleaseAll();
    J.i = i; J.arrived = false; label();
    pc.style.opacity = 0;
    later(wait, function () {
      var star = stars.find(function (s) { return s.id === J.ids[J.i]; });
      if (!star) {   // removed since the journey was built
        J.ids.splice(J.i, 1);
        if (!J.ids.length) return exit();
        return J.i < J.ids.length ? go(J.i) : finish();
      }
      J.from = J.star; J.star = star;
      J.dur = aim(star); J.t0 = performance.now(); J.at = J.t0 + J.dur;
      place(); pc.style.opacity = 1;
      if (!raf) raf = requestAnimationFrame(frame);
      later(J.dur, function () { J.arrived = true; glowTo(star, 1, performance.now()); haptic(8); });
      later(J.dur + 1300, function () { show(star); });
    });
  }
  function show(star) {
    openMemoryModal(stars.find(function (s) { return s.id === star.id; }) || star);
  }
  function finish() {
    cancel();
    closeMemoryModal();
    glowReleaseAll();
    pc.style.opacity = 0;
    bar.classList.remove("on");
    later(450, function () { end.classList.add("on"); });
  }
  function exit() {
    if (!J) return;
    var back = J.home;
    cancel();
    J = null;
    closeMemoryModal();
    glowReleaseAll();
    pc.style.opacity = 0;
    bar.classList.remove("on"); end.classList.remove("on");
    canvas.style.pointerEvents = "";
    // the class stays until the card has faded, so it does not jump sideways
    timers.push(setTimeout(function () { document.getElementById("memory-modal").classList.remove("in-journey"); cancelAnimationFrame(raf); raf = 0; }, 500));
    if (ccPhase !== "closed") closeControlCentre();
    if (back) travel(back.x, back.y, back.z);
  }

  // ── The pulse: one small canvas that follows the star ──
  function screen(star) {
    var x = star.x, y = star.y, l = pxLayerOf(star);
    if (star.type !== "memory") { var p = binaryVisualPos(star); x = p.x; y = p.y; }
    var r = canvas.getBoundingClientRect(), k = r.width / canvas.width;
    return {
      x: r.left + ((x + pxOX[l] - cam.x - canvas.width / 2) * cam.zoom + canvas.width / 2) * k,
      y: r.top + ((y + pxOY[l] - cam.y - canvas.height / 2) * cam.zoom + canvas.height / 2) * k
    };
  }
  function place() {
    var p = screen(J.star);
    pc.style.transform = "translate3d(" + p.x + "px," + p.y + "px,0)";
    return p;
  }
  function dot(x, y, r, a) {
    px.globalAlpha = a;
    px.drawImage(glow, x - r, y - r, r * 2, r * 2);
  }
  function frame(now) {
    if (!J || !J.star) { raf = requestAnimationFrame(frame); if (!J) { cancelAnimationFrame(raf); raf = 0; } return; }
    raf = requestAnimationFrame(frame);
    var p = place(), still = binaryReduceMotion, t = still ? 0 : now / 1000;
    var on = Math.max(0, Math.min(1, (now - J.at) / 900));   // brightens on arrival
    px.clearRect(-140, -140, 280, 280);
    px.globalCompositeOperation = "lighter";
    if (J.from && now < J.at && J.dur) {   // travelling trail, pointing back where we came from
      var f = screen(J.from), a = Math.atan2(f.y - p.y, f.x - p.x), fade = Math.sin(Math.PI * Math.max(0, 1 - (J.at - now) / J.dur));
      for (var n = 1; n <= 14; n++) dot(Math.cos(a) * n * 8, Math.sin(a) * n * 8, 7 - n * 0.35, fade * (1 - n / 15) * 0.6);
    }
    dot(0, 0, 34 + 10 * on + 3 * Math.sin(t * 2), 0.2 + 0.25 * on);
    for (var w = 0; w < 2; w++) {   // two soft waves, expanding
      var u = still ? 0.45 : (t / 2.8 + w / 2) % 1;
      px.globalAlpha = (1 - u) * Math.min(1, u * 5) * (0.2 + 0.4 * on);
      px.beginPath(); px.arc(0, 0, 16 + 70 * u, 0, TAU);
      px.strokeStyle = "#e6dcc8"; px.lineWidth = 1.2; px.stroke();
    }
    for (var s = 0; s < 2; s++) {   // two swirling trails with drifting motes
      for (var k = 0; k < 18; k++) {
        var ang = t * 1.7 + s * Math.PI - k * 0.13, rad = 38 + 7 * Math.sin(t * 1.3 + s * 2) - k * 0.35;
        dot(Math.cos(ang) * rad, Math.sin(ang) * rad * 0.72, 6 - k * 0.24, (1 - k / 18) * (0.25 + 0.5 * on));
      }
      for (var m = 0; m < 5; m++) {
        var q = still ? 0.5 : (t / 3.4 + m / 5 + s / 10) % 1, b = m * 2.4 + s * Math.PI + q * 2.2;
        dot(Math.cos(b) * (20 + 66 * q), Math.sin(b) * (20 + 66 * q) * 0.8, 3.2, Math.sin(Math.PI * q) * 0.6 * on);
      }
    }
    px.globalAlpha = 1;
  }
  function setup() {
    if (pc) return;
    var host = document.getElementById("universe-screen"), dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    pc = el("canvas", "", "", host); pc.id = "obs-pulse";
    pc.width = pc.height = 280 * dpr;
    px = pc.getContext("2d"); px.setTransform(dpr, 0, 0, dpr, 140 * dpr, 140 * dpr);
    glow = el("canvas"); glow.width = glow.height = 64;
    var g = glow.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,244,218,.95)"); gr.addColorStop(0.3, "rgba(196,165,116,.45)"); gr.addColorStop(1, "rgba(106,90,156,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }

  window.ChrJourney = {
    get active() { return !!J; },
    open: function () { if (J) return; setup(); build(); listen(); home(); ui.classList.add("on"); }
  };
})();
