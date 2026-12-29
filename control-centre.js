/* ═══════════════════════════════════════════════════════════
   CHRYSANTHEMUM — control-centre.js
   Cosmic artwork for the Control Centre (Phase 1: visuals only)

   Self-contained and isolated: no Firebase, no app.js globals, no
   storage, no network. The only global it adds is
   window.ChrysanthemumControlCentre.

   Usage:
     const cc = ChrysanthemumControlCentre.mount(containerElement);
     cc.featureButton   // the single Constellations & Tags hit target
     cc.destroy();

   Layers, bottom to top:
     canvas   background (nebula, galaxy, starfield)   — painted once
     canvas   far dust (twinkles + stardust behind the star)
     SVG      receding halves of both orbits + far stars
     HTML/CSS central star (+ one painted surface texture)
     SVG      approaching halves of both orbits + near stars
     canvas   near dust (stardust in front of the star)
     HTML     label + hit target
   ═══════════════════════════════════════════════════════════ */

(function (global) {
  "use strict";

  var TAU = Math.PI * 2;
  var rad = function (d) { return d * Math.PI / 180; };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (a, b, v) {
    var t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  var hex = function (h) {
    var n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  var mixc = function (a, b, t) {
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  var rgbS = function (c) {
    return "rgb(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ")";
  };
  var rgbaS = function (c, a) {
    return "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + a + ")";
  };
  var angDiff = function (a, b) {
    var d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };

  // ─── Palette (from the brief) ───
  var C = {
    deep:   hex("#05030c"),
    space:  hex("#0a0716"),
    warm:   hex("#120c22"),
    amber:  hex("#655699"),
    gold:   hex("#8380b6"),
    cream:  hex("#c7c9e6"),
    light:  hex("#d2d3ec"),
    blue:   hex("#6a5a9c"),
    ice:    hex("#a9a3d0"),
    indigo: hex("#4a4a8c"),
    lane:   hex("#0e0a18")
  };

  // ─── Seeded random + value noise (deterministic art) ───
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeNoise(seed) {
    var rand = rng(seed);
    var perm = new Uint8Array(512);
    var vals = new Float32Array(256);
    var p = [], i, j, tmp;
    for (i = 0; i < 256; i++) p.push(i);
    for (i = 255; i > 0; i--) {
      j = (rand() * (i + 1)) | 0;
      tmp = p[i]; p[i] = p[j]; p[j] = tmp;
    }
    for (i = 0; i < 512; i++) perm[i] = p[i & 255];
    for (i = 0; i < 256; i++) vals[i] = rand();
    var fade = function (t) { return t * t * t * (t * (t * 6 - 15) + 10); };

    function n2(x, y) {
      var xi = Math.floor(x), yi = Math.floor(y);
      var xf = x - xi, yf = y - yi;
      var X = xi & 255, Y = yi & 255;
      var a = vals[perm[perm[X] + Y]];
      var b = vals[perm[perm[X + 1] + Y]];
      var c = vals[perm[perm[X] + Y + 1]];
      var d = vals[perm[perm[X + 1] + Y + 1]];
      var u = fade(xf), v = fade(yf);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    function h3(X, Y, Z) { return vals[perm[perm[perm[X] + Y] + Z]]; }
    function n3(x, y, z) {
      var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
      var xf = x - xi, yf = y - yi, zf = z - zi;
      var X = xi & 255, Y = yi & 255, Z = zi & 255;
      var u = fade(xf), v = fade(yf), w = fade(zf);
      var x00 = lerp(h3(X, Y, Z),         h3(X + 1, Y, Z),         u);
      var x10 = lerp(h3(X, Y + 1, Z),     h3(X + 1, Y + 1, Z),     u);
      var x01 = lerp(h3(X, Y, Z + 1),     h3(X + 1, Y, Z + 1),     u);
      var x11 = lerp(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u);
      return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
    }
    function fbm2(x, y, oct) {
      var s = 0, a = 0.5, f = 1, n = 0;
      for (var k = 0; k < oct; k++) {
        s += a * n2(x * f + k * 17.3, y * f - k * 9.1);
        n += a; a *= 0.5; f *= 2.03;
      }
      return s / n;
    }
    function fbm3(x, y, z, oct) {
      var s = 0, a = 0.5, f = 1, n = 0;
      for (var k = 0; k < oct; k++) {
        s += a * n3(x * f + k * 13.7, y * f - k * 7.9, z * f + k * 5.3);
        n += a; a *= 0.5; f *= 2.07;
      }
      return s / n;
    }
    return { n2: n2, n3: n3, fbm2: fbm2, fbm3: fbm3 };
  }

  // ═══════════════════════════════════════════════════════════
  //  LAYOUT — adapts the composition to the viewport
  // ═══════════════════════════════════════════════════════════
  function computeLayout(W, H) {
    var aspect = W / H;
    var wide = aspect > 1.25;
    // Star radius: ~12% of the height (diameter ≈ 24%), limited by width on narrow screens
    var r = Math.min(H * 0.122, W * 0.15);
    // Taller screens spread the two orbits further apart vertically
    var vs = clamp(H / (W * 0.5625), 1, 1.5);
    var cx = W * (wide ? 0.555 : 0.5);
    var cy = H * (wide ? 0.505 : 0.52);
    var u = r / 108;
    var RxU = Math.min(W * 0.435, r * 6.6);

    return {
      W: W, H: H, aspect: aspect, r: r, u: u, cx: cx, cy: cy, vs: vs,
      galaxy: {
        x: W * (wide ? 0.38 : 0.36),
        y: H * (wide ? 0.32 : 0.28),
        a: Math.max(W * 0.56, H * 0.46),
        ratio: 0.42,
        tilt: rad(-24)
      },
      upper: {
        cx: cx, cy: cy, Rx: RxU, Rz: RxU * 0.74,
        pitch: rad(15 + 14 * (vs - 1)), yaw: rad(13), roll: rad(-15),
        yc: -r * 1.9 * vs, F: RxU * 3.9
      },
      lower: {
        cx: cx, cy: cy, Rx: RxU * 0.95, Rz: RxU * 0.95 * 0.72,
        pitch: rad(14 + 14 * (vs - 1)), yaw: rad(-12), roll: rad(-13),
        yc: r * 1.75 * vs, F: RxU * 3.9
      }
    };
  }

  // ═══════════════════════════════════════════════════════════
  //  ORBITS — real 3D ellipses, projected with perspective
  //  Stars, dust and drawn paths all call the same function, so
  //  everything stays physically attached to the path.
  // ═══════════════════════════════════════════════════════════
  function makeOrbit(cfg) {
    var sp = Math.sin(cfg.pitch), cp = Math.cos(cfg.pitch);
    var sy = Math.sin(cfg.yaw),   cyw = Math.cos(cfg.yaw);
    var sr = Math.sin(cfg.roll),  cr = Math.cos(cfg.roll);
    var orbit = { zmin: 0, zmax: 1 };

    // theta: angle round the orbit; rs: radius multiplier; lift: offset off the orbital plane
    orbit.point = function (theta, rs, lift) {
      rs = rs === undefined ? 1 : rs;
      lift = lift || 0;
      var x0 = cfg.Rx * rs * Math.cos(theta);
      var z0 = cfg.Rz * rs * Math.sin(theta);
      var y1 = -z0 * sp + lift * cp;
      var z1 = z0 * cp + lift * sp;
      var x2 = x0 * cyw + z1 * sy;
      var z2 = -x0 * sy + z1 * cyw;
      var x3 = x2 * cr - y1 * sr;
      var y3 = x2 * sr + y1 * cr + cfg.yc;
      var s = cfg.F / (cfg.F + z2);
      return {
        x: cfg.cx + x3 * s,
        y: cfg.cy + y3 * s,
        z: z2,
        s: s,
        d: (z2 - orbit.zmin) / (orbit.zmax - orbit.zmin) // 0 = nearest, 1 = farthest
      };
    };

    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < 180; i++) {
      var p = orbit.point(i / 180 * TAU);
      if (p.z < lo) lo = p.z;
      if (p.z > hi) hi = p.z;
    }
    orbit.zmin = lo;
    orbit.zmax = hi;
    return orbit;
  }

  // Brightness along an orbit: gentle noise plus a few luminous stretches
  function makeBrightness(seed, bumps) {
    var r = rng(seed);
    var p1 = r() * TAU, p2 = r() * TAU, p3 = r() * TAU;
    return function (th) {
      var v = 0.62 + 0.20 * Math.sin(3 * th + p1) + 0.13 * Math.sin(7 * th + p2) + 0.07 * Math.sin(13 * th + p3);
      for (var i = 0; i < bumps.length; i++) {
        var d = angDiff(th, bumps[i][0]) / bumps[i][1];
        v += bumps[i][2] * Math.exp(-d * d);
      }
      return clamp(v, 0.28, 1.35);
    };
  }

  var ORBIT_STYLE = {
    upper: {
      near: hex("#c7c9e6"), far: hex("#6a5a9c"),
      edge: hex("#c6c8e6"),
      glow: hex("#655699"), glowFar: hex("#6a5a9c"),
      bright: makeBrightness(11, [[rad(-115), 0.55, 0.38], [rad(35), 0.5, 0.25], [rad(150), 0.4, 0.15]]),
      wob: makeBrightness(5, [])
    },
    lower: {
      near: hex("#8380b6"), far: hex("#80789c"),
      edge: hex("#c7c9e6"),
      glow: hex("#655699"), glowFar: hex("#a9a3d0"),
      bright: makeBrightness(23, [[rad(-70), 0.5, 0.4], [rad(95), 0.45, 0.22], [rad(200), 0.5, 0.2]]),
      wob: makeBrightness(9, [])
    }
  };

  function bandOf(d) {
    if (d < 0.40) return 0;
    if (d < 0.50) return 1;
    if (d < 0.62) return 2;
    if (d < 0.80) return 3;
    return 4;
  }
  var BAND_BLUR = [0, 0.35, 0.7, 1.2, 1.9];

  function ln(a, b, color, w, op) {
    return '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) +
      '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) +
      '" stroke="' + color + '" stroke-width="' + w.toFixed(2) +
      '" stroke-opacity="' + op.toFixed(3) + '"/>';
  }

  function dotEl(p, r, color, op) {
    return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r.toFixed(2) +
      '" fill="' + color + '" fill-opacity="' + op.toFixed(3) + '"/>';
  }

  // Builds the far-half and near-half markup for one orbit
  function buildOrbitMarkup(orbit, style, u, st) {
    var N = 420, i;
    var far = [[], [], [], [], []], near = [[], [], [], [], []];
    var glowFar = [], glowNear = [];
    var pts = [], edge = [], echo = [];
    for (i = 0; i <= N; i++) {
      var th = i / N * TAU;
      pts.push(orbit.point(th));
      edge.push(orbit.point(th, 0.986));
      echo.push(orbit.point(th, 1.04));
    }
    for (i = 0; i < N; i++) {
      var a = pts[i], b = pts[i + 1];
      var thm = (i + 0.5) / N * TAU;
      var z = (a.z + b.z) / 2, d = (a.d + b.d) / 2, n = 1 - d;
      var br = style.bright(thm);
      var mx = (a.x + b.x) / 2 - st.cx, my = (a.y + b.y) / 2 - st.cy;
      var nb = smooth(1.5, 0.75, Math.sqrt(mx * mx + my * my) / st.r);
      var back = z > 0 ? 0.64 - 0.3 * nb : 1 - 0.4 * nb;
      var body = mixc(style.near, style.far, smooth(0.25, 0.9, d));
      var w = u * lerp(0.5, 1.5, Math.pow(n, 1.25)) * (0.82 + 0.34 * style.wob(thm)) * (1 - 0.25 * nb);
      var op = clamp(lerp(0.10, 0.64, Math.pow(n, 1.1)) * br * back, 0.04, 1);
      var bucket = (z > 0 ? far : near)[bandOf(d)];
      bucket.push(ln(a, b, rgbS(body), w, op));
      bucket.push(ln(edge[i], edge[i + 1], rgbS(style.edge), w * 0.42, clamp(op * 0.6, 0, 1)));
      if (i % 14 === 7) {   // fine, sparse orbital graduations
        bucket.push(ln(orbit.point(thm, 0.992), orbit.point(thm, 1.008), rgbS(body), w * 0.7, clamp(op * 0.75, 0, 1)));
      }
      if (i % 3 === 0 && i % 28 < 17 && i + 3 <= N) {   // faint dashed echo ring just outside the path
        bucket.push(ln(echo[i], echo[i + 3], rgbS(body), w * 0.5, clamp(op * 0.3, 0, 1)));
      }
      if (i % 70 === 35) {   // soft waypoint markers
        var mc = rgbS(mixc(body, C.light, 0.4)), mp = orbit.point(thm, 1);
        var mr = Math.max(u * mp.s * (0.7 + 0.9 * n), 0.6);
        bucket.push(ln(orbit.point(thm, 0.978), orbit.point(thm, 1.022), mc, w * 0.8, clamp(op * 0.8, 0, 1)));
        bucket.push(dotEl(mp, mr * 4.2, mc, clamp(op * 0.12, 0, 1)));
        bucket.push(dotEl(mp, mr * 1.5, mc, clamp(op * 0.95, 0, 1)));
      }
      if (i % 3 === 0) {
        var c = pts[Math.min(i + 3, N)];
        var gl = ln(a, c, rgbS(mixc(style.glow, style.glowFar, smooth(0.2, 0.9, d))),
          w * 3.2, (0.016 + 0.028 * n * br) * back * back);
        (z > 0 ? glowFar : glowNear).push(gl);
        if (i % 6 === 0) {   // broad ambient band under the path
          (z > 0 ? glowFar : glowNear).push(ln(a, c, rgbS(mixc(style.glow, style.glowFar, smooth(0.2, 0.9, d))),
            w * 8, (0.007 + 0.011 * n * br) * back * back));
        }
      }
    }
    return { far: far, near: near, glowFar: glowFar, glowNear: glowNear };
  }

  // ═══════════════════════════════════════════════════════════
  //  FOUR-POINTED STARS
  // ═══════════════════════════════════════════════════════════
  function star4(rx, ry, c) {
    var cx = (c * rx).toFixed(2), cy = (c * ry).toFixed(2);
    return "M0 " + (-ry) + " Q" + cx + " " + (-cy) + " " + rx + " 0 " +
      "Q" + cx + " " + cy + " 0 " + ry + " " +
      "Q" + (-cx) + " " + cy + " " + (-rx) + " 0 " +
      "Q" + (-cx) + " " + (-cy) + " 0 " + (-ry) + "Z";
  }

  var TINTS = {
    cream: { glow: C.cream, core: C.light, spike: C.cream },
    gold:  { glow: C.gold,  core: hex("#acacd3"), spike: C.gold },
    ice:   { glow: C.ice,   core: hex("#d8d3ec"), spike: C.ice }
  };

  function defsMarkup(id, W, H, u) {
    var s = "";
    // Depth blur bands + soft glow filter (full-viewport user-space regions)
    for (var b = 1; b < BAND_BLUR.length; b++) {
      s += '<filter id="' + id + "-b" + b + '" filterUnits="userSpaceOnUse" x="0" y="0" width="' + W +
        '" height="' + H + '"><feGaussianBlur stdDeviation="' + (BAND_BLUR[b] * Math.max(u, 0.8)).toFixed(2) + '"/></filter>';
    }
    s += '<filter id="' + id + '-gl" filterUnits="userSpaceOnUse" x="0" y="0" width="' + W +
      '" height="' + H + '"><feGaussianBlur stdDeviation="' + (4.2 * Math.max(u, 0.8)).toFixed(2) + '"/></filter>';
    // Star glows
    Object.keys(TINTS).forEach(function (k) {
      var t = TINTS[k];
      s += '<radialGradient id="' + id + "-g-" + k + '"><stop offset="0" stop-color="#c7c9e6" stop-opacity="0.42"/>' +
        '<stop offset="0.16" stop-color="' + rgbS(t.glow) + '" stop-opacity="0.22"/>' +
        '<stop offset="0.42" stop-color="' + rgbS(t.glow) + '" stop-opacity="0.07"/>' +
        '<stop offset="0.72" stop-color="' + rgbS(C.blue) + '" stop-opacity="0.025"/>' +
        '<stop offset="1" stop-color="' + rgbS(C.blue) + '" stop-opacity="0"/></radialGradient>';
      s += '<linearGradient id="' + id + "-s-" + k + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + rgbS(t.spike) + '" stop-opacity="0"/>' +
        '<stop offset="1" stop-color="' + rgbS(t.spike) + '" stop-opacity="0.9"/></linearGradient>';
      s += '<radialGradient id="' + id + "-d-" + k + '" cx="0.5" cy="0.5" r="0.5" fx="0.37" fy="0.34">' +
        '<stop offset="0" stop-color="' + rgbS(C.light) + '" stop-opacity="1"/>' +
        '<stop offset="0.3" stop-color="' + rgbS(t.core) + '" stop-opacity="1"/>' +
        '<stop offset="0.62" stop-color="' + rgbS(t.glow) + '" stop-opacity="0.95"/>' +
        '<stop offset="0.9" stop-color="' + rgbS(mixc(C.amber, C.blue, 0.5)) + '" stop-opacity="0.8"/>' +
        '<stop offset="1" stop-color="' + rgbS(mixc(C.amber, C.blue, 0.5)) + '" stop-opacity="0"/></radialGradient>';
    });
    return "<defs>" + s + "</defs>";
  }

  // The Constellations feature: a small constellation — five companion stars joined to one bright four-pointed star
  function constellationMarkup(id, tint) {
    var t = TINTS[tint];
    var g = 'url(#' + id + "-g-" + tint + ')';
    var P = [[0, 0], [-29, 11], [-17, -17], [17, -25], [30, 1], [10, 23]];   // [0] = the principal star
    var links = [[1, 2], [2, 0], [0, 3], [3, 4], [4, 5], [5, 0]];
    var size = [0, 2.1, 2.6, 2.3, 2.8, 1.9];
    var s = '<circle r="36" fill="' + g + '" opacity="0.45"/>';
    s += '<g stroke="' + rgbS(C.cream) + '" stroke-width="0.9" stroke-linecap="round" fill="none">';
    links.forEach(function (l, i) {
      var a = P[l[0]], b = P[l[1]], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.sqrt(dx * dx + dy * dy);
      var ga = l[0] ? size[l[0]] + 2.4 : 9, gb = l[1] ? size[l[1]] + 2.4 : 9;   // lines stop short of each star
      s += '<path class="cc-link" style="animation-delay:' + (180 + i * 80) + 'ms" stroke-opacity="0.5" d="M' +
        (a[0] + dx / d * ga).toFixed(1) + " " + (a[1] + dy / d * ga).toFixed(1) + "L" +
        (b[0] - dx / d * gb).toFixed(1) + " " + (b[1] - dy / d * gb).toFixed(1) + '"/>';
    });
    s += "</g>";
    for (var i = 1; i < P.length; i++) {
      var at = ' cx="' + P[i][0] + '" cy="' + P[i][1] + '"';
      s += '<circle' + at + ' r="' + (size[i] * 3.2).toFixed(1) + '" fill="' + g + '" opacity="0.75"/>' +
        '<circle' + at + ' r="' + size[i] + '" fill="' + rgbS(i % 2 ? C.cream : t.core) + '" opacity="0.92"/>';
    }
    s += '<circle r="17" fill="' + g + '"/>' +
      '<path d="' + star4(1.6, 17, 0.04) + '" fill="' + g + '" opacity="0.5"/>' +
      '<path d="' + star4(17, 1.6, 0.04) + '" fill="' + g + '" opacity="0.5"/>' +
      '<path d="' + star4(9, 9, 0.12) + '" fill="' + rgbS(C.cream) + '" opacity="0.6"/>' +
      '<circle r="4.6" fill="url(#' + id + "-d-" + tint + ')"/>';
    return s;
  }

  function starMarkup(id, tint, feature) {
    if (feature) return constellationMarkup(id, tint);
    var t = TINTS[tint];
    var glowR = feature ? 24 : 15;
    var long = feature ? 46 : 32;
    var disc = feature ? 8.6 : 4.8;
    var g = 'url(#' + id + "-g-" + tint + ')';
    var ring = rgbS(t.glow);
    var s = "";
    if (feature) {
      var rx = glowR * 0.95, ry = glowR * 0.3;
      s += '<circle r="' + (glowR * 1.5).toFixed(1) + '" fill="none" stroke="' + ring + '" stroke-opacity="0.12" stroke-width="0.6"/>';
      s += '<circle r="' + (glowR * 1.15).toFixed(1) + '" fill="none" stroke="' + ring +
        '" stroke-opacity="0.26" stroke-width="0.8" stroke-dasharray="0.8 4.4" stroke-linecap="round"/>';
    }
    s += '<circle r="' + (glowR * 1.4).toFixed(1) + '" fill="' + g + '" opacity="0.6"/>' +
      '<circle r="' + glowR + '" fill="' + g + '"/>' +
      '<path d="' + star4(long * 0.08, long, 0.04) + '" fill="' + g + '" opacity="0.35"/>' +
      '<path d="' + star4(long, long * 0.08, 0.04) + '" fill="' + g + '" opacity="0.35"/>';
    if (feature) {   // far half of the tilted ring, behind the body
      s += '<g transform="rotate(-22)"><path d="M' + (-rx) + ' 0A' + rx + ' ' + ry + ' 0 0 1 ' + rx + ' 0" fill="none" stroke="' +
        ring + '" stroke-opacity="0.2" stroke-width="0.8"/></g>';
    }
    s += '<circle r="' + (disc * 1.7).toFixed(1) + '" fill="' + g + '" opacity="0.8"/>' +
      '<circle r="' + disc + '" fill="url(#' + id + "-d-" + tint + ')"/>';
    if (feature) {   // near half of the ring crossing in front, with a tiny satellite
      var th = 1.15, mx = rx * Math.cos(th), my = ry * Math.sin(th);
      s += '<g transform="rotate(-22)"><path d="M' + rx + ' 0A' + rx + ' ' + ry + ' 0 0 1 ' + (-rx) + ' 0" fill="none" stroke="' +
        ring + '" stroke-opacity="0.5" stroke-width="0.9"/>' +
        '<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="3.2" fill="' + g + '" opacity="0.7"/>' +
        '<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="1.1" fill="' + rgbS(C.cream) + '" opacity="0.9"/></g>';
    }
    return s;
  }

  // ═══════════════════════════════════════════════════════════
  //  BACKGROUND — deep space, galaxy, nebula, starfield (painted once)
  // ═══════════════════════════════════════════════════════════
  function paintBackground(canvas, L, dpr, noise) {
    var W = L.W, H = L.H;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep space base
    var base = ctx.createRadialGradient(L.cx, L.cy, 0, L.cx, L.cy, Math.max(W, H) * 0.85);
    base.addColorStop(0, rgbS(C.warm));
    base.addColorStop(0.45, rgbS(C.space));
    base.addColorStop(1, rgbS(C.deep));
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    // ── Galaxy + faint ambient nebula rendered per-pixel at low resolution
    var sc = Math.min(0.5, 800 / W) * ((L.perf || 1) < 1 ? 0.8 : 1);
    var bw = Math.max(2, Math.ceil(W * sc)), bh = Math.max(2, Math.ceil(H * sc));
    var buf = document.createElement("canvas");
    buf.width = bw; buf.height = bh;
    var bctx = buf.getContext("2d");
    var img = bctx.createImageData(bw, bh);
    var data = img.data;
    var G = L.galaxy;
    var cosA = Math.cos(G.tilt), sinA = Math.sin(G.tilt);
    var ga = G.a, gb = G.a * G.ratio;
    var fq = 1 / ga;

    for (var j = 0; j < bh; j++) {
      for (var i = 0; i < bw; i++) {
        var x = i / sc, y = j / sc;
        var dx = x - G.x, dy = y - G.y;
        var u = dx * cosA + dy * sinA;
        var v = -dx * sinA + dy * cosA;
        var nu = u / ga, nv = v / gb;
        var e2 = nu * nu + nv * nv;

        var r = 0, g = 0, b = 0;

        if (e2 < 5) {
          var px = u * fq, py = v * fq;
          var warp = noise.fbm2(px * 1.3 + 3.1, py * 1.3 + 1.7, 3);
          var base1 = Math.exp(-e2 * 1.55);

          // Overlapping translucent gas bands: golden-amber and icy-blue
          var bandA = Math.exp(-Math.pow((nv + 0.14 + 0.4 * (warp - 0.5)) / 0.5, 2)) * Math.exp(-(nu - 0.1) * (nu - 0.1) * 0.8);
          var bandB = Math.exp(-Math.pow((nv - 0.30 + 0.45 * (warp - 0.5)) / 0.42, 2)) * Math.exp(-(nu + 0.15) * (nu + 0.15) * 0.8);
          var mA = noise.fbm2(px * 1.4 + 11.0, py * 1.4 + 4.0, 3);
          var mB = noise.fbm2(px * 1.6 - 7.0, py * 1.6 + 9.0, 3);
          var texA = 0.5 + 1.2 * smooth(0.25, 0.75, mA);
          var texB = 0.4 + 1.2 * smooth(0.25, 0.75, mB);
          var gasA = bandA * texA * Math.pow(base1, 0.35);
          var gasB = bandB * texB * Math.pow(base1, 0.35);

          // Soft cream-gold illuminated region
          var coreD = Math.pow((nu - 0.12) / 0.5, 2) + Math.pow((nv + 0.14) / 0.3, 2);
          var mC = noise.fbm2(px * 2.0 + 2.0, py * 2.0 - 6.0, 3);
          var core = Math.exp(-coreD * 1.3) * (0.55 + 0.7 * mC);

          // Dark molecular dust lanes
          var lane = Math.exp(-Math.pow((nv - 0.58 + 0.3 * (warp - 0.5)) / 0.15, 2)) * smooth(2.6, 0.4, e2);
          var keep = 1 - 0.86 * lane;

          var kA = 0.115 * keep, kB = 0.14 * keep, kC = 0.05 * keep, kH = 0.022;
          r = C.amber[0] * gasA * kA + C.blue[0] * gasB * kB + C.cream[0] * core * kC + C.gold[0] * base1 * kH;
          g = C.amber[1] * gasA * kA + C.blue[1] * gasB * kB + C.cream[1] * core * kC + C.gold[1] * base1 * kH;
          b = C.amber[2] * gasA * kA + C.blue[2] * gasB * kB + C.cream[2] * core * kC + C.gold[2] * base1 * kH;
        }

        // Very faint ambient clouds elsewhere, cool far from the star and warm near it
        var amb = noise.fbm2(x / W * 2.4 + 40.0, y / H * 2.0 + 12.0, 4);
        var am = smooth(0.50, 0.78, amb) * 0.05;
        var dxs = (x - L.cx) / W, dys = (y - L.cy) / H;
        var warmth = Math.exp(-(dxs * dxs + dys * dys) * 5.0);
        r += lerp(C.blue[0], C.amber[0], warmth) * am;
        g += lerp(C.blue[1], C.amber[1], warmth) * am;
        b += lerp(C.blue[2], C.amber[2], warmth) * am;

        // Wispy gas filaments (domain-warped ridged noise) + dark dust ridges
        var fx = x / W, fy = y / H;
        var qx = noise.fbm2(fx * 2.0 + 17.0, fy * 2.0 + 3.0, 3), qy = noise.fbm2(fx * 2.0 + 41.0, fy * 2.0 + 29.0, 3);
        var rg = 1 - Math.abs(2 * noise.fbm2(fx * 3.4 + 2.4 * qx, fy * 3.4 + 2.4 * qy, 4) - 1);
        var fil = Math.pow(rg, 7) * smooth(0.38, 0.7, noise.fbm2(fx * 1.7 + 60.0, fy * 1.7 + 10.0, 3)) *
          (0.18 + clamp(Math.abs(dxs) * 1.7, 0, 1)) * (1 - 0.65 * warmth);
        var hue = smooth(0.46, 0.54, noise.fbm2(fx * 1.3 + 90.0, fy * 1.3 + 50.0, 2));
        r += lerp(C.blue[0], C.amber[0], hue) * fil * 0.3;
        g += lerp(C.blue[1], C.amber[1], hue) * fil * 0.3;
        b += lerp(C.blue[2], C.amber[2], hue) * fil * 0.3;
        // Violet cloud banks, edge-lit by gold dust, kept clear of the orbital centre
        var cdn = noise.fbm2(fx * 2.3 + 2.1 * qx + 21.0, fy * 2.3 + 2.1 * qy + 5.0, 4);
        var edgeM = smooth(0.13, 0.5, Math.sqrt(dxs * dxs * 0.8 + dys * dys * 1.7));
        var cb = smooth(0.47, 0.74, cdn) * edgeM;
        var rim = Math.pow(clamp(cb * (1 - cb) * 4, 0, 1), 1.6);
        var grain = 0.55 + 0.9 * noise.n2(fx * 150 + 3.0, fy * 110 + 8.0);
        var tnt = smooth(0.35, 0.65, noise.fbm2(fx * 1.6 + 70.0, fy * 1.6 + 33.0, 2));
        r += lerp(C.blue[0], C.indigo[0], tnt) * cb * 0.3 + C.gold[0] * rim * grain * 0.085;
        g += lerp(C.blue[1], C.indigo[1], tnt) * cb * 0.3 + C.gold[1] * rim * grain * 0.085;
        b += lerp(C.blue[2], C.indigo[2], tnt) * cb * 0.3 + C.gold[2] * rim * grain * 0.085;
        var dk = 1 - 0.34 * smooth(0.74, 0.97, 1 - Math.abs(2 * noise.fbm2(fx * 2.6 + 3.0 * qy, fy * 2.6 + 3.0 * qx + 7.0, 4) - 1)) * smooth(3.2, 0.3, e2);
        r *= dk; g *= dk; b *= dk;

        var k = (j * bw + i) * 4;
        data[k]     = r > 255 ? 255 : r;
        data[k + 1] = g > 255 ? 255 : g;
        data[k + 2] = b > 255 ? 255 : b;
        data[k + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(buf, 0, 0, W, H);
    ctx.restore();

    // Vignette: deep corners
    var vg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.56);
    vg.addColorStop(0, "rgba(5,3,12,0)");
    vg.addColorStop(1, "rgba(5,3,12,0.74)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // ── Sparse starfield (+ a denser scatter of tiny stars through the galaxy)
    var rand = rng(90210);
    var colors = [C.cream, C.cream, C.cream, C.ice, C.ice, C.gold];
    function dot(x, y, rr, a, col) {
      ctx.fillStyle = rgbaS(col, a);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, TAU);
      ctx.fill();
      if (rr > 0.9) {
        var gr = ctx.createRadialGradient(x, y, 0, x, y, rr * 5);
        gr.addColorStop(0, rgbaS(col, a * 0.3));
        gr.addColorStop(1, rgbaS(col, 0));
        ctx.fillStyle = gr;
        ctx.fillRect(x - rr * 5, y - rr * 5, rr * 10, rr * 10);
      }
      if (rr > 1.3) {
        ctx.strokeStyle = rgbaS(col, a * 0.15);
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(x - rr * 5, y); ctx.lineTo(x + rr * 5, y);
        ctx.moveTo(x, y - rr * 5); ctx.lineTo(x, y + rr * 5);
        ctx.stroke();
      }
    }
    var count = Math.round(W * H / 11000 * (L.perf || 1)), s;
    for (s = 0; s < count; s++) {
      dot(rand() * W, rand() * H, 0.25 + Math.pow(rand(), 4.2) * 1.5,
        0.18 + 0.62 * rand() * rand(), colors[(rand() * colors.length) | 0]);
    }
    var gcount = Math.round(W * H / 40000 * (L.perf || 1));
    for (s = 0; s < gcount; s++) {
      var gu = (rand() * 2 - 1) * ga * 0.85, gv = (rand() * 2 - 1) * gb * 0.8;
      if ((gu * gu) / (ga * ga * 0.72) + (gv * gv) / (gb * gb * 0.72) > 1) continue;
      var gxp = G.x + gu * cosA - gv * sinA, gyp = G.y + gu * sinA + gv * cosA;
      dot(gxp, gyp, 0.28 + rand() * 0.55, 0.15 + 0.5 * rand(), colors[(rand() * colors.length) | 0]);
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  CENTRAL STAR SURFACE — granulation painted once on a small canvas
  // ═══════════════════════════════════════════════════════════
  var RAMP = [
    [-0.05, hex("#564889")],
    [0.16,  hex("#655699")],
    [0.42,  hex("#9795c4")],
    [0.70,  hex("#c4c6e5")],
    [0.92,  hex("#c7c9e6")],
    [1.10,  hex("#e2e2f4")]
  ];
  function ramp(w) {
    if (w <= RAMP[0][0]) return RAMP[0][1];
    for (var i = 1; i < RAMP.length; i++) {
      if (w <= RAMP[i][0]) {
        var t = (w - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]);
        return mixc(RAMP[i - 1][1], RAMP[i][1], t);
      }
    }
    return RAMP[RAMP.length - 1][1];
  }

  // The supernova, painted in impasto. Canvases span 2.6 x the star's diameter.
  function paintGlow(ctx, h, r, stops) {
    var g = ctx.createRadialGradient(h, h, 0, h, h, r);
    stops.forEach(function (s) { g.addColorStop(s[0], "rgba(" + s[1] + ")"); });
    ctx.fillStyle = g; ctx.fillRect(0, 0, h * 2, h * 2);
  }
  // One loaded brush stroke: a cast shadow, then bristles of slightly different tones, lit along one edge.
  function daub(ctx, rand, x, y, ang, len, w, rgb, alpha) {
    var dx = Math.cos(ang), dy = Math.sin(ang), bend = (0.1 + 0.12 * rand()) * len, n = 6, i;
    function line(off, from, to, width, c, a) {
      var ox = -dy * off, oy = dx * off;
      ctx.strokeStyle = "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x + ox + dx * from, y + oy + dy * from);
      ctx.quadraticCurveTo(x + ox - dy * bend + dx * (from + to) / 2, y + oy + dx * bend + dy * (from + to) / 2,
        x + ox + dx * to, y + oy + dy * to);
      ctx.stroke();
    }
    function tone(d) { return rgb.map(function (v) { return Math.round(clamp(v + d, 0, 255)); }); }
    ctx.lineCap = "round";
    line(w * 0.3, -len * 0.42, len * 0.42, w * 0.8, [6, 4, 20], alpha * 0.34);
    for (i = 0; i < n; i++) {
      var k = i / (n - 1) - 0.5;
      line(k * w * 0.8, -len * (0.3 + 0.2 * rand()), len * (0.28 + 0.24 * rand()), w * 0.24,
        tone((rand() - 0.5) * 34 - k * 30), alpha);
    }
    line(-w * 0.4, -len * 0.24, len * 0.3, Math.max(1, w * 0.1), tone(62), alpha * 0.6);
  }
  // Paint is lit by the core: the nearer a stroke, the paler and warmer it reads.
  function lit(c, d) {
    var k = 0.82 * Math.pow(clamp(1 - d / 0.55, 0, 1), 1.6), w = [176, 164, 204];
    return c.map(function (v, i) { return Math.round(v + (w[i] - v) * k); });
  }
  function burst(ctx, rand, h, count, r0, r1, len, w, cols, alpha) {
    for (var i = 0; i < count; i++) {
      var a = (i + rand() * 2.4) / count * TAU, lobe = 0.9 + 0.14 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 7 + 4);
      var r = (r0 + (r1 - r0) * rand()) * lobe;
      daub(ctx, rand, h + Math.cos(a) * r * h, h + Math.sin(a) * r * h, a + 0.16 + (rand() - 0.5) * 0.24,
        h * len * (0.5 + rand()), h * w * (0.5 + rand()), lit(cols[Math.floor(rand() * cols.length)], r), alpha);
    }
  }
  // Shafts of light scattering through the gas
  function shafts(ctx, rand, h, count, rgb, alpha) {
    for (var i = 0; i < count; i++) {
      var a = rand() * TAU, far = h * (0.55 + 0.45 * rand()), half = 0.008 + 0.04 * rand() * rand();
      var g = ctx.createRadialGradient(h, h, h * 0.05, h, h, far);
      g.addColorStop(0, "rgba(" + rgb + "," + alpha + ")"); g.addColorStop(1, "rgba(" + rgb + ",0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(h, h);
      ctx.arc(h, h, far, a - half, a + half); ctx.fill();
    }
  }
  // Half of the tilted ring of thrown-off matter; side 1 is behind the star, side 0 in front.
  function ringHalf(ctx, h, side) {
    var rand = rng(808 + side), cols = [[42, 40, 92], [66, 56, 116], [62, 92, 138], [124, 108, 156], [170, 176, 208]];
    ctx.save();
    ctx.translate(h, h); ctx.rotate(rad(-32));
    for (var i = 0; i < 300; i++) {
      var t = (side + rand()) * Math.PI, m = 0.74 + 0.25 * rand(), rx = h * 0.82 * m, ry = h * 0.17 * m;
      var c = cols[Math.min(4, Math.floor(rand() * 2 + Math.pow((m - 0.74) / 0.25, 3) * 3.4))];
      daub(ctx, rand, Math.cos(t) * rx, Math.sin(t) * ry, Math.atan2(ry * Math.cos(t), -rx * Math.sin(t)),
        h * (0.07 + 0.09 * rand()), h * (0.006 + 0.012 * rand()), c, side ? 0.3 : 0.55);
    }
    ctx.restore();
  }
  function paintStarShell(canvas, size) {                        // volumetric gas and light, far behind
    var S = clamp(Math.round(size), 160, 1100);
    canvas.width = S; canvas.height = S;
    var ctx = canvas.getContext("2d"), h = S / 2, rand = rng(5521), i;
    var gas = ["52,38,104", "34,58,104", "88,48,102", "30,30,82"];
    paintGlow(ctx, h, h, [[0, "110,96,170,0.5"], [0.3, "62,48,118,0.3"], [0.65, "32,34,82,0.14"], [1, "20,20,60,0"]]);
    for (i = 0; i < 170; i++) {
      var a = rand() * TAU, d = h * (0.12 + 0.56 * rand()), r = h * (0.07 + 0.17 * rand());
      var x = h + Math.cos(a) * d, y = h + Math.sin(a) * d, c = gas[i % 4];
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(" + c + ",0.17)"); g.addColorStop(1, "rgba(" + c + ",0)");
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = "lighter";
    shafts(ctx, rand, h, 70, "128,122,190", 0.13);
    ctx.globalCompositeOperation = "source-over";
    burst(ctx, rand, h, 130, 0.36, 0.66, 0.22, 0.022, [[34, 30, 82], [54, 38, 100], [32, 56, 100], [80, 44, 94]], 0.45);
  }
  function paintStarSurface(canvas, size) {                      // the blast itself, core and ring
    var S = clamp(Math.round(size), 160, 1100);
    canvas.width = S; canvas.height = S;
    var ctx = canvas.getContext("2d"), h = S / 2, rand = rng(31337);
    ringHalf(ctx, h, 1);                                        // far half, behind it
    burst(ctx, rand, h, 120, 0.25, 0.46, 0.24, 0.04, [[52, 42, 108], [78, 52, 122], [38, 74, 122], [104, 58, 112]], 0.66);
    burst(ctx, rand, h, 100, 0.14, 0.33, 0.21, 0.04, [[84, 68, 142], [112, 76, 138], [58, 102, 148], [130, 84, 128]], 0.72);
    burst(ctx, rand, h, 76, 0.07, 0.2, 0.17, 0.038, [[88, 80, 146], [116, 80, 136], [62, 106, 148]], 0.72);
    burst(ctx, rand, h, 46, 0.02, 0.1, 0.11, 0.034, [[134, 130, 184], [152, 126, 172]], 0.72);
    ctx.globalCompositeOperation = "lighter";
    shafts(ctx, rand, h, 34, "160,150,214", 0.14);
    paintGlow(ctx, h, h * 0.4, [[0, "206,196,232,0.8"], [0.1, "146,134,204,0.4"], [0.4, "112,100,184,0.3"], [1, "70,60,140,0"]]);
    ctx.globalCompositeOperation = "source-over";
    ringHalf(ctx, h, 0);                                        // near half, over the star
  }

  // ---- the same paint for the orbits and their icons ----
  var brushes = null;
  function makeBrushes() {
    return [[70, 54, 128], [50, 88, 136], [118, 70, 124], [128, 122, 182]].map(function (c, i) {
      var cv = document.createElement("canvas"); cv.width = 96; cv.height = 32;
      daub(cv.getContext("2d"), rng(90 + i), 48, 16, 0, 70, 15, c, 0.85);
      return cv;
    });
  }
  function paintOrbits(state, farCtx, nearCtx) {
    brushes = brushes || makeBrushes();
    var L = state.L;
    [farCtx, nearCtx].forEach(function (c) { c.globalCompositeOperation = "source-over"; });
    ["upper", "lower"].forEach(function (name, o) {
      var orbit = state.orbits[name], rand = rng(4000 + o), N = 150, i;
      for (i = 0; i < N; i++) {
        var th = (i + rand()) / N * TAU + state.off[name], rs = 1 + (rand() - 0.5) * 0.035;
        var p = orbit.point(th, rs, 0), q = orbit.point(th + 0.02, rs, 0), ctx = p.z > 0 ? farCtx : nearCtx;
        var w = L.u * p.s * (26 + 34 * rand());
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
        ctx.globalAlpha = (0.16 + 0.34 * rand()) * (p.z > 0 ? 0.55 : 1);
        ctx.drawImage(brushes[Math.floor(rand() * 4)], -w / 2, -w / 6, w, w / 3);
        ctx.restore();
      }
    });
    [farCtx, nearCtx].forEach(function (c) { c.globalCompositeOperation = "lighter"; c.globalAlpha = 1; });
  }
  var haloArt = "";
  function paintedHalo() {                                       // a tiny impasto bloom behind each icon
    if (haloArt) return haloArt;
    var cv = document.createElement("canvas"); cv.width = cv.height = 160;
    var ctx = cv.getContext("2d"), rand = rng(77);
    paintGlow(ctx, 80, 80, [[0, "130,116,196,0.55"], [0.5, "64,50,120,0.22"], [1, "40,36,90,0"]]);
    burst(ctx, rand, 80, 46, 0.18, 0.55, 0.34, 0.07, [[62, 46, 112], [44, 76, 124], [104, 62, 114]], 0.55);
    return (haloArt = cv.toDataURL());
  }

  function raysMarkup() {
    return "";                                   // no spikes or glints
  }

  // ═══════════════════════════════════════════════════════════
  //  DUST SPRITES
  // ═══════════════════════════════════════════════════════════
  function makeSprite(col) {
    var c = document.createElement("canvas");
    c.width = c.height = 48;
    var g = c.getContext("2d");
    var gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, rgbaS(col, 1));
    gr.addColorStop(0.16, rgbaS(col, 0.68));
    gr.addColorStop(0.42, rgbaS(col, 0.16));
    gr.addColorStop(1, rgbaS(col, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 48, 48);
    return c;
  }

  // ═══════════════════════════════════════════════════════════
  //  STAR DEFINITIONS
  // ═══════════════════════════════════════════════════════════
  var STARS = [
    // The single designated feature control
        { id: "constellations", orbit: "upper", theta: rad(-122), size: 1.0, tint: "cream", feature: true }
  ];
  // Seconds per revolution; the two orbits turn at different rates and in opposite senses
  var ORBIT_MOTION = {
    upper: { period: 300, dir: -1 },
    lower: { period: 400, dir: 1 }
  };

  // ═══════════════════════════════════════════════════════════
  //  MOUNT
  // ═══════════════════════════════════════════════════════════
  var instanceCount = 0;

  // Essential layout travels with the script, so a missing or stale stylesheet cannot leave only the background.
  // Inserted first in <head>, so your own stylesheets still override it.
  var CSS = [
    ":where(#control-centre) { position: fixed; inset: 0; z-index: 100; }",
    ":where(#control-centre.cc-idle) { visibility: hidden; pointer-events: none; }",
    ":where(#control-centre:not(.cc-in)) { opacity: 0; pointer-events: none; }",
    ".cc-root { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; background: #05060f; touch-action: none; user-select: none; -webkit-user-select: none; }",
    ".cc-root.cc-dragging { cursor: grabbing !important; }",
    ".cc-layer { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; pointer-events: none; }",
    ".cc-star { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; }",
    ".cc-star > *, .cc-star__body > * { position: absolute; display: block; border-radius: 50%; }",
    ".cc-star__halo, .cc-star__corona, .cc-star__body, .cc-star__rays { left: calc(var(--cc-d) / -2); top: calc(var(--cc-d) / -2); width: var(--cc-d); height: var(--cc-d); }",
    ".cc-star__halo { transform: scale(2.6); background: radial-gradient(circle, rgba(131,128,182,.22), rgba(106,90,156,.08) 40%, transparent 70%); }",
    ".cc-star__corona { transform: scale(1.6); background: radial-gradient(circle, transparent 28%, rgba(214,215,238,.14) 38%, transparent 70%); animation: cc-breathe 9s ease-in-out infinite; }",
    ".cc-star__corona--cool { transform: scale(2); background: radial-gradient(circle, transparent 25%, rgba(140,150,230,.1) 45%, transparent 70%); animation-duration: 14s; }",
    ".cc-star__body > * { left: 0; top: 0; width: 100%; height: 100%; }",
    ".cc-star__shell { animation: cc-spin 160s linear infinite; }",
    ".cc-star__surface { animation: cc-spin 220s linear infinite reverse; }",
    ".cc-star__shade { background: radial-gradient(circle closest-side, rgba(228,228,246,.3), transparent 45%); }",
    ".cc-star__rays { overflow: visible; transform: scale(1.7); opacity: .7; }",
    ".cc-pstar { position: absolute; left: 0; top: 0; pointer-events: none; will-change: transform; }",
    ".cc-pstar svg { display: block; width: 100%; height: 100%; overflow: visible; }",
    ".cc-pstar__halo { position: absolute; inset: -40%; border-radius: 50%; background: radial-gradient(circle, rgba(214,215,238,.2), transparent 65%); animation: cc-breathe 6s ease-in-out infinite; }",
    ".cc-ui { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }",
    ".cc-label { position: absolute; left: 0; top: 0; white-space: nowrap; color: #c7c9e7; font-size: 13px; letter-spacing: .22em; text-transform: uppercase; }",
    ".cc-exit, .cc-feature { position: absolute; left: 0; top: 0; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; }",
    ".cc-exit { width: var(--cc-d); height: var(--cc-d); margin: calc(var(--cc-d) / -2) 0 0 calc(var(--cc-d) / -2); }",
    ".cc-feature { width: 64px; height: 64px; margin: -32px 0 0 -32px; }",
    ".cc-exit:focus-visible, .cc-feature:focus-visible { outline: 1px solid rgba(199,201,231,.6); }",
    "@keyframes cc-breathe { 50% { opacity: .6; } }",
    "@keyframes cc-spin { to { transform: rotate(360deg); } }",
    "@keyframes cc-fade { from { opacity: 0; } }",
    ".cc-root.cc-enter > * { animation-name: cc-fade; animation-duration: .7s; animation-iteration-count: 1; }",
    ".cc-root.cc-paused * { animation-play-state: paused; }",
    ".cc-root.cc-reduced * { animation: none !important; }",
    ".cc-root .cc-star__rays, .cc-root .cc-star__shade, .cc-root .cc-star__corona--cool { background: none; animation: none; }",
    ".cc-root .cc-star__halo { transform: scale(3.2); background: radial-gradient(circle closest-side, rgba(157,157,201,.16), rgba(131,128,182,.06) 45%, transparent); animation: nova-breathe 9s ease-in-out infinite; }",
    ".cc-root .cc-star__corona { transform: none; background: radial-gradient(circle closest-side, transparent 92%, rgba(201,203,232,.5), transparent); opacity: 0; animation: nova-wave 11s cubic-bezier(.2,.6,.4,1) infinite; }",
    ".cc-root .cc-star__body { animation: nova-pulse 9s ease-in-out infinite; }",
    ".cc-root .cc-star__body > canvas { left: -80%; top: -80%; width: 260%; height: 260%; border-radius: 0; }",
    ".cc-root .cc-star__shell { animation: nova-shell 14s ease-in-out infinite; }",
    ".cc-root .cc-star__surface { animation: cc-spin 240s linear infinite; }",
    "@keyframes nova-breathe { 50% { opacity: .72; } }",
    "@keyframes nova-pulse { 50% { transform: scale(1.018); } }",
    "@keyframes nova-shell { 50% { transform: scale(1.035); opacity: .7; } }",
    "@keyframes nova-wave { 0% { transform: scale(1.05); opacity: 0; } 12% { opacity: .28; } 70%, 100% { transform: scale(2.7); opacity: 0; } }",
    ".cc-root.cc-reduced .cc-star * { animation: none; }",
    ".cc-root.cc-paused .cc-star * { animation-play-state: paused; }",
    ".cc-root .cc-star__halo { background: radial-gradient(circle closest-side, rgba(128,112,220,.22), rgba(80,100,190,.08) 50%, transparent); }",
    ".cc-root .cc-star__corona { background: radial-gradient(circle closest-side, transparent 90%, rgba(170,170,245,.45), transparent); }",
    ".cc-root .cc-star__shell { animation: cc-spin 200s linear infinite; }",
    ".cc-root .cc-star__surface { animation: none; }",
    ".cc-root .cc-star__shade { background: radial-gradient(circle closest-side, rgba(190,184,236,.4), rgba(150,140,240,.18) 55%, transparent); mix-blend-mode: screen; animation: nova-heart 6s ease-in-out infinite; }",
    "@keyframes nova-heart { 0%, 100% { opacity: .35; transform: scale(.9); } 50% { opacity: .8; transform: scale(1.18); } }",
    ".cc-root .cc-star__body > canvas { left: -200%; top: -200%; width: 500%; height: 500%; }",
    ".cc-root .cc-star__halo { transform: scale(5); }",
    ".cc-root .cc-star__rays { left: -200%; top: -200%; width: 500%; height: 500%; transform: none; opacity: .5; background: repeating-conic-gradient(from 7deg, transparent 0 9deg, rgba(150,142,214,.2) 12deg, transparent 15deg 23deg); -webkit-mask: radial-gradient(circle closest-side, transparent 4%, #000 18%, transparent 92%); mask: radial-gradient(circle closest-side, transparent 4%, #000 18%, transparent 92%); animation: nova-turn 140s linear infinite; }",
    ".cc-root .cc-pstar__halo { inset: -65%; background: var(--cc-halo) center / contain no-repeat; animation: cc-spin 90s linear infinite; }",
    "@keyframes nova-turn { to { transform: rotate(-360deg); } }",
    ".cc-root .cc-pstar svg { position: relative; }",
    ".cc-root .cc-pstar__halo { inset: -8%; opacity: .6; }",
    ".cc-root .cc-star__shade { opacity: .5; }",
    "@keyframes nova-heart { 0%, 100% { opacity: .2; transform: scale(.9); } 50% { opacity: .45; transform: scale(1.15); } }",
    ".cc-root .cc-label { color: #dcdcf4; text-shadow: 0 0 6px #08061a, 0 0 12px #08061a, 0 1px 2px #08061a; }"
  ].join("\n");
  function ensureStyles() {
    if (document.getElementById("cc-style")) return;
    var st = document.createElement("style");
    st.id = "cc-style";
    st.textContent = CSS;
    document.head.insertBefore(st, document.head.firstChild);
  }

  function mount(container, options) {
    ensureStyles();
    container.style.setProperty("--cc-halo", "url(" + paintedHalo() + ")");
    options = options || {};
    var uid = "cc" + (++instanceCount);
    var noise = makeNoise(7741);

    // ── DOM
    var root = document.createElement("div");
    root.className = "cc-root";
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "Control Centre");
    root.innerHTML =
      '<canvas class="cc-layer cc-bg" aria-hidden="true"></canvas>' +
      '<canvas class="cc-layer cc-anim" aria-hidden="true"></canvas>' +
      '<canvas class="cc-layer cc-dust-far" aria-hidden="true"></canvas>' +
      '<svg class="cc-layer cc-svg-far" aria-hidden="true" focusable="false"></svg>' +
            '<div class="cc-layer cc-stars-far" aria-hidden="true"></div>' +
      '<div class="cc-star" aria-hidden="true">' +
        '<div class="cc-star__halo"></div>' +
        '<div class="cc-star__corona cc-star__corona--cool"></div>' +
        '<div class="cc-star__corona"></div>' +
        '<div class="cc-star__body"><canvas class="cc-star__shell"></canvas><canvas class="cc-star__surface"></canvas><div class="cc-star__shade"></div></div>' +
        '<svg class="cc-star__rays" viewBox="-300 -300 600 600" focusable="false"></svg>' +
      '</div>' +
      '<svg class="cc-layer cc-svg-near" aria-hidden="true" focusable="false"></svg>' +
            '<div class="cc-layer cc-stars-near" aria-hidden="true"></div>' +
      '<canvas class="cc-layer cc-dust-near" aria-hidden="true"></canvas>' +
      '<div class="cc-ui">' +
                '<span class="cc-label">Constellations</span>' +
        '<button type="button" class="cc-exit" aria-label="Exit Control Centre"></button>' +
        '<button type="button" class="cc-feature" aria-label="Constellations"></button>' +
      '</div>';
    container.appendChild(root);

    var q = function (s) { return root.querySelector(s); };
    var bgCanvas = q(".cc-bg"), farCanvas = q(".cc-dust-far"), nearCanvas = q(".cc-dust-near");
    var svgFar = q(".cc-svg-far"), svgNear = q(".cc-svg-near");
    var animCanvas = q(".cc-anim"), animCtx = animCanvas.getContext("2d");
    var starsFar = q(".cc-stars-far"), starsNear = q(".cc-stars-near");
    var starEl = q(".cc-star"), surface = q(".cc-star__surface"), shell = q(".cc-star__shell"), rays = q(".cc-star__rays");
        var label = q(".cc-label"), feature = q(".cc-feature"), exitBtn = q(".cc-exit");
    rays.innerHTML = raysMarkup();
    // Unique ray gradient id per instance
    rays.innerHTML = rays.innerHTML.replace(/CCRAY/g, uid + "-ray");

    var farCtx = farCanvas.getContext("2d");
    var nearCtx = nearCanvas.getContext("2d");

    var sprites = {
      cream: makeSprite(C.cream), gold: makeSprite(C.gold),
      ice: makeSprite(C.ice), amber: makeSprite(C.amber)
    };

    var state = {
      L: null, orbits: null, dust: null, stars: [], ambient: [], twinkles: [],
      dynDpr: 1, animDpr: 1, surfaceSize: 0, labelW: 0, labelH: 0, off: { upper: 0, lower: 0 }, path: null,
      perf: 1, time: 0, last: 0, suppress: false,
      reduced: false, raf: 0, t0: 0, destroyed: false, resizeTimer: 0, lastKey: ""
    };

    // Device capability: tablets / low-core / low-memory devices get fewer particles and a lower DPR cap
    var nav = global.navigator || {};
    var lowPower = !!(global.matchMedia && global.matchMedia("(pointer: coarse)").matches) ||
      (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;

    var mq = global.matchMedia ? global.matchMedia("(prefers-reduced-motion: reduce)") : null;
    state.reduced = !!(mq && mq.matches);
    root.classList.toggle("cc-reduced", state.reduced);

    // ── Dust: clustered along selected stretches of each orbit
    function makeDust(L) {
      var rand = rng(4242);
      var per = clamp(Math.round(L.W * L.H / 9000 * L.perf), 90, 220);
      var out = { upper: [], lower: [] };
      ["upper", "lower"].forEach(function (name, oi) {
        var centres = [];
        for (var c = 0; c < 4; c++) centres.push([rand() * TAU, 0.35 + rand() * 0.35, 0.5 + rand() * 0.6]);
        centres[0] = oi ? [rad(172), 0.7, 1.9] : [rad(160), 0.6, 1.0];
        var ph = rand() * TAU;
        var density = function (th) {
          var v = 0.16 + 0.22 * (0.5 + 0.5 * Math.sin(5 * th + ph));
          for (var k = 0; k < centres.length; k++) {
            var d = angDiff(th, centres[k][0]) / centres[k][1];
            v += centres[k][2] * Math.exp(-d * d);
          }
          return v;
        };
        var cols = oi === 0 ? ["cream", "cream", "ice", "gold"] : ["gold", "gold", "cream", "amber", "ice"];
        var guard = 0;
        while (out[name].length < per && guard++ < per * 40) {
          var th = rand() * TAU;
          if (rand() * 1.5 > density(th)) continue;
          var gauss = (rand() + rand() + rand() - 1.5) * 0.9;
          out[name].push({
            th: th,
            rs: 1 + gauss * (rand() < 0.12 ? 0.04 : 0.011),
            lift: (rand() + rand() + rand() - 1.5) * 9,
            sp: 0.6 + rand() * 0.9,
            size: 0.55 + Math.pow(rand(), 2.2) * 1.9,
            a: 0.25 + rand() * 0.6,
            ph: rand() * TAU,
            col: cols[(rand() * cols.length) | 0]
          });
        }
      });
      return out;
    }

    function makeAmbient(L) {
      var rand = rng(777);
      var n = clamp(Math.round(L.W * L.H / 60000 * L.perf), 8, 28);
      var list = [];
      for (var i = 0; i < n; i++) {
        list.push({
          x: rand() * L.W, y: rand() * L.H,
          ax: 6 + rand() * 18, ay: 5 + rand() * 14,
          fx: 0.03 + rand() * 0.05, fy: 0.025 + rand() * 0.05,
          px: rand() * TAU, py: rand() * TAU,
          size: 0.5 + rand() * 1.1, a: 0.12 + rand() * 0.32,
          col: ["cream", "gold", "ice"][(rand() * 3) | 0]
        });
      }
      var tw = [];
      var tn = clamp(Math.round(L.W * L.H / 120000 * L.perf), 5, 12);
      for (var k = 0; k < tn; k++) {
        tw.push({
          x: rand() * L.W, y: rand() * L.H, size: 1.0 + rand() * 1.4,
          f: 0.25 + rand() * 0.5, ph: rand() * TAU, col: rand() < 0.3 ? "ice" : "cream"
        });
      }
      return { ambient: list, twinkles: tw };
    }

        // ── Per-orbit lookup table: projection, scale and opacity computed once per build, never while dragging
    var LUT_N = 720;
    function buildLut(orbit, L) {
      var T = { x: new Float64Array(LUT_N), y: new Float64Array(LUT_N), z: new Float64Array(LUT_N), k: new Float64Array(LUT_N),
        n: new Float64Array(LUT_N), on: new Float64Array(LUT_N), of: new Float64Array(LUT_N), bg: new Uint8Array(LUT_N) };
      for (var i = 0; i < LUT_N; i++) {
        var p = orbit.point(i / LUT_N * TAU, 1, 0), nn = 1 - p.d;
        var op = clamp(0.42 + 0.58 * Math.pow(nn, 0.8), 0, 1);
        T.x[i] = p.x; T.y[i] = p.y; T.z[i] = p.z; T.n[i] = nn;
        T.k[i] = L.u * p.s * (0.6 + 0.55 * nn);
        T.on[i] = op;
        T.of[i] = op * (1 - 0.6 * smooth(1.3, 0.6, Math.hypot(p.x - L.cx, p.y - L.cy) / L.r));
        T.bg[i] = p.z > 0 ? 1 : 0;
      }
      return T;
    }

    // ── Full (re)build for a given size
    function rebuild() {
      rectCache = null;
      var W = container.clientWidth, H = container.clientHeight;
      if (W < 40 || H < 40) return;
      // The artwork is expensive to paint: only repaint when the size or pixel ratio really changed
      var sizeKey = W + "x" + H + "@" + (global.devicePixelRatio || 1);
      if (state.builtKey === sizeKey) return;
      state.builtKey = sizeKey;
      var L = computeLayout(W, H);
      state.L = L;
      state.perf = lowPower ? 0.65 : 1;
      L.perf = state.perf;
      var dpr = Math.min(global.devicePixelRatio || 1, lowPower ? 1.5 : 2);
      state.dynDpr = dpr;
      state.animDpr = Math.min(global.devicePixelRatio || 1, lowPower ? 1 : 1.5);
      animCanvas.width = Math.round(W * state.animDpr);
      animCanvas.height = Math.round(H * state.animDpr);

      root.style.setProperty("--cc-d", (L.r * 2).toFixed(1) + "px");

      // Canvases
      paintBackground(bgCanvas, L, dpr, noise);
      [farCanvas, nearCanvas].forEach(function (cv) {
        cv.width = Math.round(W * state.dynDpr);
        cv.height = Math.round(H * state.dynDpr);
      });

      // Orbits
      state.orbits = { upper: makeOrbit(L.upper), lower: makeOrbit(L.lower) };
      // Fixed path samples used to map a drag position onto an orbit
      state.path = {};
      ["upper", "lower"].forEach(function (name) {
        var P = [];
        for (var pi = 0; pi < 360; pi++) { var pth = pi / 360 * TAU, pp = state.orbits[name].point(pth); P.push({ x: pp.x, y: pp.y, th: pth }); }
        state.path[name] = P;
      });
      var mu = buildOrbitMarkup(state.orbits.upper, ORBIT_STYLE.upper, L.u, L);
      var ml = buildOrbitMarkup(state.orbits.lower, ORBIT_STYLE.lower, L.u, L);

      function layerMarkup(half, glowKey, idp) {
        var s = '<g fill="none" stroke-linecap="butt">';
        s += '<g filter="url(#' + idp + '-gl)">' + mu[glowKey].join("") + ml[glowKey].join("") + "</g>";
        for (var b = 4; b >= 0; b--) {
          s += "<g" + (b > 0 ? ' filter="url(#' + idp + "-b" + b + ')"' : "") + ">" +
            mu[half][b].join("") + ml[half][b].join("") + "</g>";
        }
        return s + "</g>";
      }
            [svgFar, svgNear].forEach(function (sv) {
        sv.setAttribute("viewBox", "0 0 " + W + " " + H);
        sv.setAttribute("preserveAspectRatio", "none");
      });
      svgFar.innerHTML = defsMarkup(uid + "f", W, H, L.u) + layerMarkup("far", "glowFar", uid + "f");
      svgNear.innerHTML = defsMarkup(uid + "n", W, H, L.u) + layerMarkup("near", "glowNear", uid + "n");

            // Stars: one pre-rendered element each, moved by CSS transform between two stationary containers
      starsFar.textContent = "";
      starsNear.textContent = "";
      state.lut = { upper: buildLut(state.orbits.upper, L), lower: buildLut(state.orbits.lower, L) };
      state.byOrbit = { upper: [], lower: [] };
      state.stars = STARS.map(function (def, si) {
        var T = state.lut[def.orbit], mk = 0, k;
        for (k = 0; k < LUT_N; k++) if (T.k[k] > mk) mk = T.k[k];
        var ref = def.size * (def.feature ? 1.15 : 1) * mk;       // largest on-screen scale: raster once at this size, only ever scale down
        var half = def.feature ? 68 : 44, px = 2 * half * ref, id = uid + "p" + si;
        var el = document.createElement("div");
        el.className = "cc-pstar";
        el.style.cssText = "width:" + px.toFixed(2) + "px;height:" + px.toFixed(2) + "px;margin:" +
          (-px / 2).toFixed(2) + "px 0 0 " + (-px / 2).toFixed(2) + "px";
        el.innerHTML = (def.feature ? '<span class="cc-pstar__halo"></span>' : "") + '<svg viewBox="' + (-half) + " " + (-half) + " " + (2 * half) + " " + (2 * half) + '" focusable="false">' +
          defsMarkup(id, W, H, L.u) + starMarkup(id, def.tint, !!def.feature) + "</svg>";
        return { def: def, el: el, ref: ref, bg: -1, tf: "", op: "" };
      });
      state.stars.forEach(function (s) { state.byOrbit[s.def.orbit].push(s); });
      // Central star
            starEl.style.transform = "translate(" + L.cx.toFixed(1) + "px," + L.cy.toFixed(1) + "px)";
      exitBtn.style.transform = starEl.style.transform;
      var surfPx = Math.round(Math.min(1100, L.r * 2 * 5 * dpr));
      if (Math.abs(surfPx - state.surfaceSize) > 24 || !state.surfaceSize) {
        paintStarSurface(surface, surfPx, noise, state.perf);
        paintStarShell(shell, surfPx, noise, state.perf);
        state.surfaceSize = surfPx;
      }

      // Particles
      var key = Math.round(W / 40) + "x" + Math.round(H / 40);
      if (!state.dust || state.lastKey !== key) {
        state.dust = makeDust(L);
        var amb = makeAmbient(L);
        state.ambient = amb.ambient;
        state.twinkles = amb.twinkles;
        state.lastKey = key;
      }

      state.labelW = label.offsetWidth;
      state.labelH = label.offsetHeight;
      drawStatic();
      placeStars();
      render(state.time);
    }

    // ── Per-frame drawing
    function drawSprite(ctx, name, x, y, size, alpha) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprites[name], x - size, y - size, size * 2, size * 2);
    }

    // Static stardust: painted once per build, never redrawn per frame
    function drawStatic() {
      var L = state.L, dpr = state.dynDpr;
      [farCtx, nearCtx].forEach(function (c) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, c.canvas.width, c.canvas.height);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.globalCompositeOperation = "lighter";
      });
      paintOrbits(state, farCtx, nearCtx);
      ["upper", "lower"].forEach(function (name) {
        var orbit = state.orbits[name], list = state.dust[name];
        for (var k = 0; k < list.length; k++) {
          var d = list[k];
                    var pt = orbit.point(d.th + state.off[name], d.rs, d.lift * L.u);
          var n = 1 - pt.d;
          var nb = smooth(1.5, 0.75, Math.hypot(pt.x - L.cx, pt.y - L.cy) / L.r);
          var a = d.a * (0.28 + 0.85 * n) * (pt.z > 0 ? 0.7 : 1) * (1 - 0.55 * nb);
          var sz = (d.size * L.u * pt.s * (0.5 + 0.8 * n) * 1.9) + 0.5;
          drawSprite(pt.z > 0 ? farCtx : nearCtx, d.col, pt.x, pt.y, sz, a > 1 ? 1 : a);
        }
      });
      farCtx.globalAlpha = 1;
      nearCtx.globalAlpha = 1;
    }

        // Stars sit at (fixed angle + their orbit's drag offset); depth container follows the stored depth
    function placeStars() { placeOrbit("upper"); placeOrbit("lower"); }
    function placeOrbit(name) {
      var L = state.L;
      if (!L || !state.lut) return;
      var T = state.lut[name], list = state.byOrbit[name], off = state.off[name], N = LUT_N, fp = null;
      for (var i = 0; i < list.length; i++) {
        var s = list[i], def = s.def;
        var f = ((def.theta + off) / TAU) % 1;
        f = (f < 0 ? f + 1 : f) * N;
        if (f >= N) f -= N;
        var i0 = f | 0, t = f - i0, i1 = i0 + 1 === N ? 0 : i0 + 1;
        var bg = T.bg[i0] === T.bg[i1] ? T.bg[i0] : (lerp(T.z[i0], T.z[i1], t) > 0 ? 1 : 0);
        if (s.bg !== bg) { (bg ? starsFar : starsNear).appendChild(s.el); s.bg = bg; }   // reparent only on a real depth change
        var x = lerp(T.x[i0], T.x[i1], t), y = lerp(T.y[i0], T.y[i1], t);
        var sc = def.size * (def.feature ? 1.15 : 1) * lerp(T.k[i0], T.k[i1], t);
        var oa = bg ? T.of : T.on;
        var tf = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0) scale(" + (sc / s.ref).toFixed(4) + ")";
        var op = lerp(oa[i0], oa[i1], t).toFixed(3);
        if (tf !== s.tf) { s.el.style.transform = tf; s.tf = tf; }
        if (op !== s.op) { s.el.style.opacity = op; s.op = op; }
                        s.hx = x; s.hy = y; s.hr = def.feature ? Math.max(22 * sc, 28) : 15 * sc;   // live hit area for starting an orbit drag on a star
        if (def.feature) fp = { x: x, y: y, sc: sc, n: lerp(T.n[i0], T.n[i1], t) };
      }
      if (fp) {
        var ft = "translate(" + fp.x.toFixed(1) + "px," + fp.y.toFixed(1) + "px)";
        if (ft !== state.ft) { feature.style.transform = ft; state.ft = ft; }
        var lw = state.labelW, lh = state.labelH, pad = 14;
        var lx = clamp(fp.x - lw / 2, pad, L.W - lw - pad);
        var ly = clamp(fp.y + 26 * L.u + 14 * fp.sc, pad, L.H - lh - pad);
        var lt = "translate(" + lx.toFixed(1) + "px," + ly.toFixed(1) + "px)";
        if (lt !== state.lt) { label.style.transform = lt; state.lt = lt; }
        var lo = (0.32 + 0.26 * fp.n).toFixed(3);
        if (lo !== state.lo) { label.style.opacity = lo; state.lo = lo; }
      }
    }
    // Animated particles only: drifting motes and twinkles on one shared canvas
    function render(t) {
      var L = state.L;
      if (!L) return;
      var dpr = state.animDpr, c = animCtx, i, p, tw;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, animCanvas.width, animCanvas.height);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalCompositeOperation = "lighter";
      for (i = 0; i < state.ambient.length; i++) {
        p = state.ambient[i];
        drawSprite(c, p.col,
          p.x + Math.sin(t * p.fx + p.px) * p.ax, p.y + Math.cos(t * p.fy + p.py) * p.ay,
          p.size * 2.4 * L.u + 1, p.a);
      }
      for (i = 0; i < state.twinkles.length; i++) {
        p = state.twinkles[i];
        tw = 0.55 + 0.45 * Math.sin(t * p.f + p.ph);
        drawSprite(c, p.col, p.x, p.y, p.size * 3.2, 0.1 + 0.36 * tw);
      }
      c.globalAlpha = 1;
    }
    function loop(now) {
      if (state.destroyed || state.dragging) return;
      state.raf = global.requestAnimationFrame(loop);
      var dt = Math.min((now - state.last) / 1000, 0.1);
      if (dt * 1000 < (lowPower ? 40 : 28)) return;
      state.last = now;
      state.time += dt;
      render(state.time);
    }
    function start() {
      cancelAnimationFrame(state.raf);
      if (state.dragging || state.paused) return;
      if (state.reduced || document.hidden) { render(state.time); return; }
      state.last = performance.now();
      state.raf = global.requestAnimationFrame(loop);
    }
    function onVis() {
      if (document.hidden) { if (drag) endDrag(); cancelAnimationFrame(state.raf); } else start();
    }
    document.addEventListener("visibilitychange", onVis);

    // ── Drag along an orbit: the path is fixed, only the attached stars slide
        var drag = null, rectCache = null, press = null;
    function localXY(e) {
      var b = rectCache || root.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    }
    function nearest(name, x, y, around, span) {
      var P = state.path[name], best = -1, bd = 1e12;
      for (var i = 0; i < P.length; i++) {
        if (around !== undefined && Math.abs(angDiff(P[i].th, around)) > span) continue;
        var dx = P[i].x - x, dy = P[i].y - y, dd = dx * dx + dy * dy;
        if (dd < bd) { bd = dd; best = i; }
      }
      return best < 0 ? null : { th: P[best].th, d: Math.sqrt(bd) };
    }
        function pickOrbit(p) {
      var tol = Math.max(22, 30 * state.L.u), pick = null;
      ["upper", "lower"].forEach(function (name) {
        var h = nearest(name, p.x, p.y);
        if (h && h.d < tol && (!pick || h.d < pick.d)) pick = { name: name, th: h.th, d: h.d };
      });
      if (!pick) {
        for (var si = 0; si < state.stars.length; si++) {
          var s = state.stars[si];
          if (s.hr && Math.hypot(p.x - s.hx, p.y - s.hy) < s.hr) {
            var hs = nearest(s.def.orbit, p.x, p.y);
            if (hs) { pick = { name: s.def.orbit, th: hs.th, d: hs.d }; break; }
          }
        }
      }
      return pick;
    }
    function onDown(e) {
      if (!state.L || (e.pointerType === "mouse" && e.button !== 0)) return;
      rectCache = null;
            var p = localXY(e), pick = pickOrbit(p);
      press = (!pick && e.target === exitBtn) ? { id: e.pointerId, x0: p.x, y0: p.y, moved: false } : null;
      if (!pick) return;
      rectCache = root.getBoundingClientRect();
      drag = { id: e.pointerId, name: pick.name, x0: p.x, y0: p.y, last: pick.th, acc: 0, off0: state.off[pick.name], moved: false };
    }
    function onMove(e) {
      var p = localXY(e);
            if (!drag) {
        if (press && e.pointerId === press.id && !press.moved && Math.hypot(p.x - press.x0, p.y - press.y0) >= 9) press.moved = true;
        if (e.pointerType === "mouse" && state.L) root.style.cursor = pickOrbit(p) ? "grab" : "";
        return;
      }
      if (e.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(p.x - drag.x0, p.y - drag.y0) < 9) return;
        drag.moved = true;
        state.dragging = true;               // a real drag has begun: pause the ambient canvas
        cancelAnimationFrame(state.raf);
        try { root.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        root.classList.add("cc-dragging");
      }
      drag.px = p.x; drag.py = p.y; drag.dirty = true;   // keep only the latest position
      if (!drag.raf) drag.raf = global.requestAnimationFrame(applyDrag);
      e.preventDefault();
    }
    function applyDrag() {
      if (!drag) return;
      drag.raf = 0;
      if (!drag.dirty) return;
      drag.dirty = false;
      var h = nearest(drag.name, drag.px, drag.py, drag.last, rad(70));
      if (!h) return;
      drag.acc += angDiff(h.th, drag.last);
      drag.last = h.th;
            var no = drag.off0 + drag.acc;
      if (no === state.off[drag.name]) return;     // nothing moved
      state.off[drag.name] = no;
            placeOrbit(drag.name);
      drawStatic();
    }
    function endDrag() {
      if (!drag) return;
      if (drag.raf) { cancelAnimationFrame(drag.raf); drag.raf = 0; }
      var d = drag;
      if (d.moved) {
        applyDrag();                          // commit the latest pointer position
        state.suppress = true;
        setTimeout(function () { state.suppress = false; }, 0);
        try { root.releasePointerCapture(d.id); } catch (err) { /* ignore */ }
        root.classList.remove("cc-dragging");
      }
      drag = null;
      rectCache = null;
      if (d.moved) { state.dragging = false; start(); }   // resume the ambient canvas (start() cancels any prior loop)
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.id) return;
      endDrag();
    }
    function onLost(e) {
            if (drag && drag.moved && e.target === root && e.pointerId === drag.id) endDrag();
    }
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onUp);
    root.addEventListener("lostpointercapture", onLost);
    root.addEventListener("touchcancel", endDrag, { passive: true });
        feature.addEventListener("click", function (e) {
      if (state.suppress) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
    exitBtn.addEventListener("click", function (e) {
      var pr = press; press = null;
      if (state.suppress || state.dragging) return;
      // Pointer clicks must have started on the Control Star itself and not moved past the drag threshold; keyboard clicks (detail 0) are allowed
      if (e.detail !== 0 && (!pr || pr.moved)) return;
      cancelAnimationFrame(state.raf);
      if (options.onExit) options.onExit();
    });

    // ── Events
    function onMotionChange() {
      state.reduced = !!(mq && mq.matches);
      root.classList.toggle("cc-reduced", state.reduced);
      start();
    }
    if (mq) {
      if (mq.addEventListener) mq.addEventListener("change", onMotionChange);
      else if (mq.addListener) mq.addListener(onMotionChange);
    }

    var ro = null;
    function scheduleRebuild() {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(function () { if (state.booted) rebuild(); }, 120);
    }
    if (global.ResizeObserver) {
      ro = new ResizeObserver(scheduleRebuild);
      ro.observe(container);
    } else {
      global.addEventListener("resize", scheduleRebuild);
    }

    // Wait for the serif face so the label is measured correctly
    function boot() {
      if (state.destroyed) return;
      state.booted = true;
      rebuild();
      start();
      if (options.onReady) options.onReady();
    }
    if (document.fonts && document.fonts.load) {
      var fired = false;
      var go = function () { if (!fired) { fired = true; boot(); } };
      setTimeout(go, 600);
      document.fonts.load('400 20px "Cormorant Garamond"').then(go, go);
    } else {
      boot();
    }

    return {
      root: root,
      // The single designated feature control. No action is attached yet.
      featureButton: feature,
      resize: function () { if (state.booted) rebuild(); start(); },
      // Freeze everything (ambient canvas and CSS motion) while hidden or while a transition is running
      pause: function () {
        state.paused = true;
        if (drag) endDrag();
        cancelAnimationFrame(state.raf);
        root.classList.add("cc-paused");
      },
      resume: function () {
        state.paused = false;
        root.classList.remove("cc-paused");
        if (state.booted) rebuild();
        start();
      },
      // The constellation joins its stars, one link after another, as the Control Centre arrives
      playEnter: function () {
        root.classList.remove("cc-enter");
        void root.offsetWidth;
        root.classList.add("cc-enter");
      },
      destroy: function () {
        state.destroyed = true;
        document.removeEventListener("visibilitychange", onVis);
        root.removeEventListener("pointerdown", onDown);
        root.removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerup", onUp);
        root.removeEventListener("pointercancel", onUp);
        root.removeEventListener("lostpointercapture", onLost);
        root.removeEventListener("touchcancel", endDrag);
        if (drag && drag.raf) cancelAnimationFrame(drag.raf);
        cancelAnimationFrame(state.raf);
        clearTimeout(state.resizeTimer);
        if (ro) ro.disconnect(); else global.removeEventListener("resize", scheduleRebuild);
        if (mq) {
          if (mq.removeEventListener) mq.removeEventListener("change", onMotionChange);
          else if (mq.removeListener) mq.removeListener(onMotionChange);
        }
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  }

  global.ChrysanthemumControlCentre = { mount: mount };
})(window);
