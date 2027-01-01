/* Stargazing entry: Control Centre pulse → black hole → binary → warp → opening state.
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
    "#sg canvas,#sg .sg-end{position:absolute;inset:0;width:100%;height:100%}" +
    "#sg .sg-end{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box;" +
    "opacity:0;visibility:hidden;transform:scale(1.06);transition:opacity 1.4s,transform 2s cubic-bezier(.2,.7,.2,1),visibility 1.4s}" +
    "#sg.sg-open .sg-end{opacity:1;visibility:visible;transform:none}" +
    "#sg h1{font-weight:300;font-size:clamp(44px,11vw,88px);letter-spacing:.08em;margin:0}" +
    "#sg p{font-style:italic;font-size:clamp(17px,4.5vw,22px);opacity:.65;margin:14px 0 0;max-width:22em}" +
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
  // A filament of light along a curved path, with a shimmer across its wake
  function comet(g, a, b, u) {
    var mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.4, my = (a.y + b.y) / 2 - (b.x - a.x) * 0.4;
    function at(v) {
      var w = 1 - v;
      return { x: w * w * a.x + 2 * w * v * mx + v * v * b.x, y: w * w * a.y + 2 * w * v * my + v * v * b.y };
    }
    var prev = at(u);
    for (var i = 1; i <= 26; i++) {
      var p = at(clamp(u - i * 0.013)), f = 1 - i / 27, j = Math.sin(i * 0.9 - u * 30) * 3 * (1 - f);
      g.strokeStyle = "rgba(176,204,250," + (0.75 * f * f) + ")"; g.lineWidth = 0.4 + 3 * f; g.lineCap = "round";
      g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(p.x + j, p.y - j); g.stroke();
      prev = p;
    }
    var h = at(u);
    glow(g, h.x, h.y, 20, "170,200,255", 0.55); glow(g, h.x, h.y, 5, "255,248,232", 0.95);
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

  // Gravitational shear of the live universe pixels: inner annuli turn and magnify more
  function lens(g, c, R, w) {
    var n = S.low ? 0 : 26, sx = canvas.width / innerWidth, sy = canvas.height / innerHeight;
    for (var i = 0; i < n; i++) {
      var out = R * (1 - i / n), f = (i + 1) / n;
      g.save(); g.beginPath(); g.arc(c.x, c.y, out, 0, TAU); g.clip();
      g.globalAlpha = Math.min(1, w * 3) * Math.min(1, (i + 1) / 7);
      g.translate(c.x, c.y); g.rotate(w * f * f * 2.4); g.scale(1 + w * f * 0.35, 1 + w * f * 0.35);
      g.drawImage(canvas, (c.x - out) * sx, (c.y - out) * sy, out * 2 * sx, out * 2 * sy, -out, -out, out * 2, out * 2);
      g.restore();
    }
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
    if (t > 1350 && !S.left) { S.left = true; closeControlCentre(); }
    var k = binaryCentre();
    if (t > 1450) {
      var m = ease(seg(t, 1450, 3300));
      camAnim = null; glide = null;
      cam.x = lerp(S.cam.x, k.cx - canvas.width / 2, m);
      cam.y = lerp(S.cam.y, k.cy - canvas.height / 2, m);
      cam.zoom = lerp(S.cam.zoom, Math.min(1.1, Math.min(W, H) / 820), m) * (1 + 0.5 * Math.pow(seg(t, 5800, 8000), 2));
    }
    // 4. Continuous orbital acceleration (speed rises with u³)
    var acc = seg(t, 3400, 7400);
    binaryBoost += dt * 0.014 * acc * acc * acc;

    var c = worldToScreen(k.cx + pxOX[5], k.cy + pxOY[5]), z = cam.zoom;
    var warp = ease(seg(t, 5900, 7700));
    if (warp > 0) lens(g, c, Math.max(W, H) * (0.2 + 0.28 * warp), warp);
    g.globalCompositeOperation = "lighter";

    // 2. Icon → black hole, which draws it in and re-emits it
    if (t < 900) { wave(g, S.from, 16, t / 900); comet(g, S.from, S.hole, ease(t / 900)); }
    var bh = seg(t, 800, 1900);
    wave(g, S.hole, S.hr, bh * 1.5, true);
    wave(g, S.hole, S.hr, seg(t, 1300, 2100));
    if (t < 1900) glow(g, S.hole.x, S.hole.y, S.hr * 2, "190,170,140", 0.22 * Math.sin(Math.PI * bh));
    // 3. Through space to the binary
    if (t > 1450 && t < 3300) comet(g, S.hole, c, ease(seg(t, 1450, 3300)));
    wave(g, c, 90 * z, seg(t, 3250, 4300));

    var heat = ease(seg(t, 3200, 6800)) * (1 - seg(t, 7400, 8000));
    if (heat > 0) {
      var st = starsAt(k);
      glow(g, st[0].x, st[0].y, (45 + 55 * heat) * z, "244,214,160", 0.35 * heat);
      glow(g, st[1].x, st[1].y, (40 + 50 * heat) * z, "170,196,250", 0.35 * heat);
      // accelerating matter: arcs lengthen with speed, then spiral into the centre
      var speed = 0.0004 + 0.008 * acc * acc, n = S.low ? 40 : 100;
      for (var i = 0; i < n; i++) {
        var h = (i * 0.618034) % 1, r = (60 + 300 * h) * z * (1 - 0.86 * warp * (0.6 + 0.4 * h));
        S.a[i] += dt * speed * (1.5 - h);
        var len = 0.03 + speed * 90 * (1.4 - h);
        g.strokeStyle = "rgba(" + (i % 3 ? "168,192,238" : "236,214,172") + "," + heat * (0.18 + 0.4 * (1 - h)) + ")";
        g.lineWidth = i % 11 ? 0.8 : 1.6;
        g.beginPath(); g.ellipse(c.x, c.y, r, r * lerp(0.48, 1, warp), -0.3 * (1 - warp), S.a[i], S.a[i] + Math.min(len, 2.2)); g.stroke();
      }
      glow(g, c.x, c.y, 110 * z * heat, "255,238,212", 0.6 * Math.pow(seg(t, 6400, 7300), 2) * (1 - seg(t, 7300, 7900)));
    }
    g.globalCompositeOperation = "source-over";

    // 5. The horizon opens from the barycentre and the viewer passes through it
    var gate = seg(t, 6800, 8600);
    if (gate > 0) {
      var far = Math.hypot(Math.max(c.x, W - c.x), Math.max(c.y, H - c.y));
      var R = 4 + Math.pow(gate, 2.6) * far * 1.7;
      var q = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, R * 1.25);
      q.addColorStop(0, "rgb(4,5,14)"); q.addColorStop(0.66, "rgb(8,11,27)");
      q.addColorStop(0.8, "rgba(40,56,104," + 0.9 * (1 - gate * gate) + ")"); q.addColorStop(1, "rgba(8,11,27,0)");
      g.fillStyle = q; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(238,224,196," + 0.7 * (1 - gate) + ")"; g.lineWidth = 1.2;
      g.beginPath(); g.arc(c.x, c.y, R * 0.9, 0, TAU); g.stroke();
    }
    if (t < 8600) S.raf = requestAnimationFrame(frame);
    else arrive();
  }

  function arrive() {
    var g = S.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    var q = g.createRadialGradient(S.cv.width / 2, S.cv.height / 2, 0, S.cv.width / 2, S.cv.height / 2, Math.max(S.cv.width, S.cv.height) * 0.75);
    q.addColorStop(0, "#0e1330"); q.addColorStop(1, "#04050e");
    g.fillStyle = q; g.fillRect(0, 0, S.cv.width, S.cv.height);
    S.cv.style.cssText = "object-fit:cover";
    S.el.classList.add("sg-open");
    S.sky = window.ChrSky ? ChrSky.mount(S.el) : null;
    if (S.sky) {                        // the world replaces the flat backdrop; the title then withdraws
      S.cv.style.display = "none";
      var end = S.el.querySelector(".sg-end");
      end.style.pointerEvents = "none";
      S.timer = setTimeout(function () { end.style.opacity = "0"; }, 5000);
    }
    S.btn.textContent = "Return to the universe";
    api.covering = true;               // universe rendering rests behind the opaque sky
    S.el.focus();
  }

  function exit() {
    if (!S) return;
    var s = S; S = null;
    cancelAnimationFrame(s.raf);
    clearTimeout(s.timer);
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
    el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="sg-end"><h1>Stargazing</h1>' +
      "<p>You’ve arrived. The sky is open.</p></div><button type=\"button\">Cancel</button>";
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
    S.btn.addEventListener("click", exit);
    window.addEventListener("keydown", onKey, true);
    S.el.focus();
    if (binaryReduceMotion) { closeControlCentre(); arrive(); }   // reduced motion: a quiet cross-fade
    else S.raf = requestAnimationFrame(frame);
  }

  var api = window.ChrStargazing = { open: open, close: exit, covering: false };
})();
