/* Stargazing entry: Control Centre pulse → black hole → binary → dive between the stars → world.
   Reads app.js globals (cam, canvas, BIN, binaryCentre…). Writes no data. */
(function () {
  "use strict";
  var S = null, TAU = Math.PI * 2;
  var css = document.createElement("style");
  css.textContent =
    ".cc-stargazing{transition:box-shadow .4s,background-color .4s}" +
    ".cc-stargazing:hover,.cc-stargazing:focus-visible{box-shadow:0 0 0 1px rgba(188,214,251,.35),0 0 22px rgba(138,170,230,.28)}" +
    ".cc-stargazing:active{background:rgba(188,214,251,.14)}" +
    "#sg{position:fixed;inset:0;z-index:10000;touch-action:none;color:#e8dcc4;font-family:'Cormorant Garamond',serif}" +
    "#sg canvas{position:absolute;inset:0;width:100%;height:100%}" +
    "#sg button{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(28px + env(safe-area-inset-bottom,0px));min-height:44px;padding:0 20px;" +
    "background:none;border:0;border-bottom:1px solid rgba(232,220,196,.25);color:inherit;font:400 17px 'Cormorant Garamond',serif;white-space:nowrap;cursor:pointer;opacity:.75}" +
    "#sg.sg-out{opacity:0;transition:opacity .8s;pointer-events:none}";
  document.head.appendChild(css);

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(t, a, b) { return clamp((t - a) / (b - a)); }
  function ease(u) { return u * u * (3 - 2 * u); }
  function lerp(a, b, u) { return a + (b - a) * u; }

  function glow(g, x, y, r, rgb, a) {
    if (r <= 0 || a <= 0) return;
    var q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, "rgba(" + rgb + "," + a + ")");
    q.addColorStop(1, "rgba(" + rgb + ",0)");
    g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  // Foreshortened wavefronts: drawn inward (receiving) or outward (transmitting)
  function wave(g, c, r, u, inward) {
    if (u <= 0 || u >= 1) return;
    for (var i = 0; i < 3; i++) {
      var v = clamp(u * 1.4 - i * 0.18);
      if (!v || v === 1) continue;
      var R = r * (inward ? 2.6 - 1.8 * ease(v) : 0.8 + 2.4 * ease(v));
      g.strokeStyle = "rgba(" + (i ? "150,180,235" : "240,222,190") + "," + 0.5 * Math.sin(Math.PI * v) + ")";
      g.lineWidth = 1.6 - i * 0.4;
      g.beginPath(); g.ellipse(c.x, c.y, R, R * 0.42, -0.35, i * 1.7 + v, i * 1.7 + v + 4.6); g.stroke();
    }
  }

  function starsAt(k) {
    var th = binaryTheta(Date.now());
    return [BIN.bb, BIN.cf].map(function (spec) {
      var p = binaryOrbitPoint(spec.R, th + spec.ph, k.cx, k.cy);
      return worldToScreen(p.x + pxOX[5], p.y + pxOY[5]);
    });
  }

  function frame(now) {
    if (!S) return;
    var t = now - S.t0, g = S.g, W = innerWidth, H = innerHeight;
    var dt = Math.min(50, now - S.last); S.last = now;
    if (S.cv.width !== Math.round(W * S.dpr) || S.cv.height !== Math.round(H * S.dpr)) {
      S.cv.width = Math.round(W * S.dpr); S.cv.height = Math.round(H * S.dpr);
    }
    g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); g.clearRect(0, 0, W, H);

    // 1. Leave the Control Centre and carry the camera to the binary
    if (t > 150 && !S.left) { S.left = true; closeControlCentre(); }
    var k = binaryCentre();
    if (t > 200) {
      var m = ease(seg(t, 200, 1100));
      camAnim = null; glide = null;
      cam.x = lerp(S.cam.x, k.cx - canvas.width / 2, m);
      cam.y = lerp(S.cam.y, k.cy - canvas.height / 2, m);
      cam.zoom = lerp(S.cam.zoom, Math.min(1.1, Math.min(W, H) / 820), m) * (1 + 11 * Math.pow(seg(t, 1500, 2600), 3));
    }
    // 4. Continuous orbital acceleration (speed rises with u³)
    var acc = seg(t, 400, 1700);
    binaryBoost += dt * 0.024 * acc * acc * acc;

    var c = worldToScreen(k.cx + pxOX[5], k.cy + pxOY[5]), z = cam.zoom;
    var warp = ease(seg(t, 1600, 2300));
    g.globalCompositeOperation = "lighter";

    // 2. A brief activation; the binary answers at once
    wave(g, S.from, 18, t / 400);
    wave(g, c, 90 * z, seg(t, 250, 1000));

    var heat = ease(seg(t, 300, 1300)) * (1 - seg(t, 1800, 2300));
    if (heat > 0) {
      var st = starsAt(k);
      glow(g, st[0].x, st[0].y, (45 + 55 * heat) * z, "244,214,160", 0.35 * heat);
      glow(g, st[1].x, st[1].y, (40 + 50 * heat) * z, "170,196,250", 0.35 * heat);
      // accelerating matter: arcs lengthen with speed, then spiral into the centre
      var speed = 0.0004 + 0.008 * acc * acc, n = S.low ? 40 : 100;
      for (var i = 0; i < n; i++) {
        var h = (i * 0.618034) % 1, r = (60 + 300 * h) * Math.min(z, 1.4);
        S.a[i] += dt * speed * (1.5 - h);
        var len = 0.03 + speed * 90 * (1.4 - h);
        g.strokeStyle = "rgba(" + (i % 3 ? "168,192,238" : "236,214,172") + "," + heat * (0.18 + 0.4 * (1 - h)) + ")";
        g.lineWidth = i % 11 ? 0.8 : 1.6;
        g.beginPath(); g.ellipse(c.x, c.y, r, r * 0.48, -0.3, S.a[i], S.a[i] + Math.min(len, 2.2)); g.stroke();
      }
    }
    // 5. Warp: starlight streaks past while space deepens into the world's blue
    if (warp > 0) {
      var far = Math.hypot(W, H);
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "rgba(9,13,38," + ease(seg(t, 1900, 2550)) + ")"; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter"; g.lineCap = "round";
      for (var j = 0, count = S.low ? 70 : 170; j < count; j++) {
        var k1 = (j * 0.618034) % 1, ang = j * 2.39996, u = (k1 + Math.pow(seg(t, 1500, 2700), 2) * 2.6) % 1;
        var d = 12 + u * u * far * 0.75, len = 2 + warp * u * far * 0.14;
        g.strokeStyle = "rgba(" + (j % 7 ? "176,204,250," : "244,218,170,") + warp * u * (1 - 0.6 * seg(t, 2350, 2700)) + ")";
        g.lineWidth = 0.4 + 1.8 * u;
        g.beginPath(); g.moveTo(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d);
        g.lineTo(c.x + Math.cos(ang) * (d + len), c.y + Math.sin(ang) * (d + len)); g.stroke();
      }
    }
    g.globalCompositeOperation = "source-over";
    if (t < 2700) S.raf = requestAnimationFrame(frame);
    else arrive();
  }

  function arrive() {
    binaryBoost = 0;                                     // unseen here, so the return has no orbit jump
    S.sky = window.ChrSky ? ChrSky.mount(S.el) : null;   // mounts beneath the warp canvas
    if (S.sky) {                                         // the warp dissolves into the world
      S.cv.style.transition = "opacity .7s"; S.cv.style.opacity = "0";
    } else {
      S.el.style.background = "#090d26"; S.cv.style.display = "none";
    }
    S.btn.textContent = "Return to the universe";
    api.covering = true;               // universe rendering rests behind the opaque sky
    S.arrived = true;
    S.el.focus();
  }

  function travel() {
    var s = S, sky = s.sky, t0 = performance.now(), W = innerWidth, H = innerHeight;
    var a = sky.stars(), d0 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
    var mid0 = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
    var endZoom = Math.max(0.6, Math.min(1.2, s.cam.zoom)), k = binaryCentre();
    function place(z) {
      camAnim = null; glide = null; cam.zoom = z;
      cam.x = k.cx - canvas.width / 2; cam.y = k.cy - canvas.height / 2;
      return starsAt(k);
    }
    var p = place(1), unit = Math.max(1, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y));
    s.returning = true; api.covering = false;
    s.el.style.pointerEvents = "none"; s.cv.style.display = "none"; s.btn.style.display = "none";
    (function step(now) {
      if (S !== s) return;
      var t = Math.max(0, now - t0), look = ease(seg(t, 0, 1000)), fly = ease(seg(t, 600, 2700)), join = ease(seg(t, 1100, 1900));
      k = binaryCentre();
      // separation grows geometrically, so the approach reads as constant travel
      var d = d0 * Math.pow(unit * endZoom / d0, fly), main = place(d / unit);
      var to = { x: (main[0].x + main[1].x) / 2, y: (main[0].y + main[1].y) / 2 };
      var cur = sky.stars(), cd = Math.hypot(cur[0].x - cur[1].x, cur[0].y - cur[1].y) || 1;
      var mx = lerp(mid0.x, to.x, look), my = lerp(mid0.y, to.y, look);
      var pos = cur.map(function (c, i) {
        var x = mx + (c.x - (cur[0].x + cur[1].x) / 2) * d / cd, y = my + (c.y - (cur[0].y + cur[1].y) / 2) * d / cd;
        return { x: lerp(x, main[i].x, join), y: lerp(y, main[i].y, join) };
      });
      sky.view({ stars: pos, dx: mx - mid0.x, dy: my - mid0.y, fx: mx, fy: my, zoom: 1 + 3 * fly,
        size: 1 + 2.5 * fly, fade: 1 - ease(seg(t, 1500, 2700)) });
      if (t < 2750) s.raf = requestAnimationFrame(step);
      else { s.cam = { x: cam.x, y: cam.y, zoom: cam.zoom }; exit(true); }
    })(t0);
  }

  function exit(done) {
    if (!S) return;
    if (done !== true && S.arrived && S.sky && !binaryReduceMotion) { if (!S.returning) travel(); return; }
    var s = S; S = null;
    cancelAnimationFrame(s.raf);
    window.removeEventListener("keydown", onKey, true);
    if (ccPhase !== "closed") closeControlCentre();
    camAnim = null; glide = null;
    cam.x = s.cam.x; cam.y = s.cam.y; cam.zoom = s.cam.zoom;
    binaryBoost = 0;
    api.covering = false;
    s.el.classList.add("sg-out");
    setTimeout(function () { if (s.sky) s.sky.destroy(); s.el.remove(); }, 850);
  }
  function onKey(e) {
    if (e.key === "Escape") exit();
    if (e.key !== "Tab" && e.key !== "Enter" && e.key !== " ") e.stopPropagation();
    if (e.key === "Tab") { e.preventDefault(); if (S) S.btn.focus(); }
  }

  function open(button, hole) {
    if (S || ccPhase !== "open") return;
    var el = document.createElement("div");
    el.id = "sg"; el.tabIndex = -1; el.style.outline = "none"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Stargazing");
    el.innerHTML = '<canvas aria-hidden="true"></canvas><button type="button">Cancel</button>';
    document.body.appendChild(el);
    var r = button.getBoundingClientRect(), cv = el.querySelector("canvas");
    var low = (navigator.deviceMemory || 8) <= 3 || binaryPerf.q <= 0.5;
    S = {
      el: el, cv: cv, g: cv.getContext("2d"), btn: el.querySelector("button"), low: low,
      dpr: Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5),
      from: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
      hole: { x: hole.x, y: hole.y }, hr: Math.max(36, Math.min(hole.r, 100)),
      cam: { x: cam.x, y: cam.y, zoom: cam.zoom },
      a: Array.from({ length: 100 }, function (_, i) { return i * 2.4; }),
      t0: performance.now(), last: performance.now(), raf: 0
    };
    S.btn.addEventListener("click", function () { exit(); });
    window.addEventListener("keydown", onKey, true);
    S.el.focus();
    if (binaryReduceMotion) { closeControlCentre(); arrive(); }   // reduced motion: a quiet cross-fade
    else S.raf = requestAnimationFrame(frame);
  }

  var api = window.ChrStargazing = { open: open, close: exit, covering: false };
})();
