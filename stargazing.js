/* Stargazing entry: activate → camera to the binary → orbital surge → warp → world.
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
  // one soft ring answers the tap
  function ripple(g, c, u) {
    if (u <= 0 || u >= 1) return;
    g.strokeStyle = "rgba(240,222,190," + 0.55 * Math.sin(Math.PI * u) + ")"; g.lineWidth = 1.4;
    g.beginPath(); g.arc(c.x, c.y, 14 + 90 * (1 - Math.pow(1 - u, 3)), 0, TAU); g.stroke();
  }
  // light drawn out behind each star along its real orbit; longer as it speeds up
  function trails(g, k, speed, alpha) {
    var th = binaryTheta(Date.now());
    [[BIN.bb, "244,214,160"], [BIN.cf, "170,196,250"]].forEach(function (e) {
      var prev = null;
      for (var i = 0; i <= 28; i++) {
        var u = i / 28, p = binaryOrbitPoint(e[0].R, th + e[0].ph - u * (0.25 + 2.5 * speed), k.cx, k.cy);
        var q = worldToScreen(p.x + pxOX[5], p.y + pxOY[5]);
        if (prev) {
          g.strokeStyle = "rgba(" + e[1] + "," + alpha * Math.pow(1 - u, 1.4) + ")";
          g.lineWidth = Math.max(0.6, 12 * cam.zoom * (1 - u));
          g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(q.x, q.y); g.stroke();
        } else glow(g, q.x, q.y, 90 * cam.zoom, e[1], alpha * 0.6);
        prev = q;
      }
    });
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
    var t = Math.max(0, now - S.t0), g = S.g, W = innerWidth, H = innerHeight;
    if (S.cv.width !== Math.round(W * S.dpr) || S.cv.height !== Math.round(H * S.dpr)) {
      S.cv.width = Math.round(W * S.dpr); S.cv.height = Math.round(H * S.dpr);
    }
    g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); g.clearRect(0, 0, W, H);

    // 1. Activation, then 2. the camera settles on the binary
    if (t > 120 && !S.left) { S.left = true; closeControlCentre(); }
    var k = binaryCentre(), acc = seg(t, 650, 1450), warp = ease(seg(t, 1300, 1750));
    if (t > 150) {
      var m = ease(seg(t, 150, 950));
      camAnim = null; glide = null;
      cam.x = lerp(S.cam.x, k.cx - canvas.width / 2, m);
      cam.y = lerp(S.cam.y, k.cy - canvas.height / 2, m);
      cam.zoom = lerp(S.cam.zoom, Math.min(1.1, Math.min(W, H) / 820), m) * (1 + 3 * Math.pow(seg(t, 1300, 1950), 3));
    }
    // 3. One short surge of the orbit
    binaryBoost = 6.5 * Math.pow(acc, 2.4);

    var c = worldToScreen(k.cx + pxOX[5], k.cy + pxOY[5]);
    g.globalCompositeOperation = "lighter"; g.lineCap = "round";
    ripple(g, S.from, t / 450);
    var heat = ease(seg(t, 650, 1100)) * (1 - ease(seg(t, 1500, 1900)));
    if (heat > 0) trails(g, k, acc * acc, 0.5 * heat);
    // 4. Warp: starlight streaks past while space deepens into the world's blue
    if (warp > 0) {
      var far = Math.hypot(W, H);
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "rgba(9,13,38," + ease(seg(t, 1450, 1950)) + ")"; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      for (var j = 0, count = S.low ? 70 : 150; j < count; j++) {
        var k1 = (j * 0.754878) % 1, ang = j * 2.39996, u = (k1 + Math.pow(seg(t, 1300, 2100), 2) * 1.3) % 1;
        var d = 12 + u * u * far * 0.75, len = 2 + warp * u * far * 0.14;
        g.strokeStyle = "rgba(" + (j % 7 ? "176,204,250," : "244,218,170,") + warp * u + ")";
        g.lineWidth = 0.4 + 1.8 * u;
        g.beginPath(); g.moveTo(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d);
        g.lineTo(c.x + Math.cos(ang) * (d + len), c.y + Math.sin(ang) * (d + len)); g.stroke();
      }
    }
    g.globalCompositeOperation = "source-over";
    if (t < 1950) S.raf = requestAnimationFrame(frame);
    else arrive();
  }

  function arrive() {
    var s = S;
    binaryBoost = 0;                                     // unseen here, so the return has no orbit jump
    s.sky = window.ChrSky ? ChrSky.mount(s.el) : null;   // mounts beneath the warp canvas
    if (s.sky) {                                         // the warp dissolves into the world
      s.cv.style.transition = "opacity .6s"; s.cv.style.opacity = "0";
      if (!binaryReduceMotion) settle(s);
    } else {
      s.el.style.background = "#090d26"; s.cv.style.display = "none";
    }
    s.btn.textContent = "Return to the universe";
    api.covering = true;               // universe rendering rests behind the opaque sky
    s.arrived = true;
    s.el.focus();
  }

  // the camera comes to rest: a last little of the forward motion, fading out
  function settle(s) {
    var t0 = performance.now();
    (function step(now) {
      if (S !== s || s.returning) return;
      var u = clamp((now - t0) / 1100), z = 1 + 0.12 * Math.pow(1 - u, 3), W = innerWidth, H = innerHeight;
      if (u >= 1) { s.sky.view(null); return; }
      s.sky.view({ stars: s.sky.stars(), look: { x: W / 2, y: H / 2 }, zoom: z, skyZoom: 1 + (z - 1) * 0.4, size: 1, fade: 1, land: 1 });
      s.raf = requestAnimationFrame(step);
    })(t0);
  }

  // Return: the camera turns to the binary in this sky, then flies to it until it is the universe's binary.
  function travel() {
    var s = S, sky = s.sky, t0 = performance.now();
    var endZoom = Math.max(0.6, Math.min(1.2, s.cam.zoom));
    s.returning = true; api.covering = false; drawOnce = true;
    cancelAnimationFrame(s.raf);
    s.el.style.pointerEvents = "none"; s.cv.style.display = "none"; s.btn.style.display = "none";
    (function step(now) {
      if (S !== s) return;
      var t = Math.max(0, now - t0), turn = ease(seg(t, 0, 1300)), fly = ease(seg(t, 1000, 2700));
      var W = innerWidth, H = innerHeight, k = binaryCentre(), s0 = sky.skyScale();
      var th = binaryTheta(Date.now());
      var off = [BIN.bb, BIN.cf].map(function (b) { return binaryOrbitPoint(b.R, th + b.ph, 0, 0); });
      // where the camera looks: from the middle of the scene to the binary's place in this sky
      var bin = { x: W * 0.4, y: H * 0.37 };
      var look = { x: lerp(W / 2, bin.x, turn), y: lerp(H / 2, bin.y, turn) };
      var mx = W / 2 + (bin.x - look.x), my = H / 2 + (bin.y - look.y);
      var k1 = s0 * Math.pow(endZoom / s0, fly);     // geometric growth reads as steady travel
      // the universe camera holds its binary exactly under this one, so the cross-fade cannot drift
      camAnim = null; glide = null; cam.zoom = k1;
      cam.x = k.cx - canvas.width / 2 - (mx - W / 2) / k1;
      cam.y = k.cy - canvas.height / 2 - (my - H / 2) / k1;
      sky.view({
        stars: off.map(function (p) { return { x: mx + p.x * k1, y: my + p.y * k1 }; }),
        look: look, zoom: 1 + 2.4 * fly, skyZoom: 1 + 1.1 * fly, size: 1 + 1.8 * fly,
        fade: 1 - ease(seg(t, 1600, 2700)), land: 1 - ease(seg(t, 1500, 2300))
      });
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
      cam: { x: cam.x, y: cam.y, zoom: cam.zoom },
      t0: performance.now(), raf: 0
    };
    S.btn.addEventListener("click", function () { exit(); });
    window.addEventListener("keydown", onKey, true);
    S.el.focus();
    if (binaryReduceMotion) { closeControlCentre(); arrive(); }   // reduced motion: a quiet cross-fade
    else S.raf = requestAnimationFrame(frame);
  }

  var api = window.ChrStargazing = { open: open, close: exit, covering: false };
})();
