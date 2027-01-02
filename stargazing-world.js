/* The Stargazing world, after the user's original artwork.
   WebGL sky (nebulae, stars, Big Bang + Confession) under a 2D painted land.
   ChrSky.mount(parent) → handle {anchors, destroy()} or null. Writes no data. */
(function () {
  "use strict";
  // Open sky reserved for future comets and memory stars (fractions of the frame)
  var ANCHORS = [{ x: 0.76, y: 0.28, r: 0.1 }, { x: 0.72, y: 0.52, r: 0.1 }, { x: 0.18, y: 0.14, r: 0.08 }];
  var TAU = Math.PI * 2;

  var VS = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  var FS = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH", "precision highp float;", "#else", "precision mediump float;", "#endif",
    "uniform vec2 res,cam,bb,cf;uniform float t,px,zm,sz;uniform vec2 look;",
    "float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
    "float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}",
    "float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}",
    // one depth layer of stars: jittered grid, each with its own size, tint and twinkle
    "vec3 stars(vec2 q,float cell,float keep,float size){q/=cell*px;vec2 i=floor(q),f=fract(q);float k=h(i+7.1);if(k<keep)return vec3(0);",
    " vec2 o=.2+.6*vec2(h(i+1.3),h(i+2.9));float d=length(f-o)*cell,m=pow(h(i+4.7),5.),r=size*(.45+1.3*m);",
    " float tw=.75+.25*sin(t*(.3+1.4*h(i+8.))+k*60.);vec3 c=mix(vec3(.72,.82,1.),vec3(1.,.9,.72),step(.86,h(i+3.3)));",
    " return c*tw*(.3+.9*m)*(smoothstep(r,0.,d)+m*.2*exp(-d/(r*2.5))*smoothstep(cell*.2,0.,d));}",
    // a sun: granulated core, soft corona, faint breathing
    "vec3 sun(vec2 d,float r,vec3 c,float s){float l=length(d)/r;float g=n(d/r*4.+vec2(t*.12,-t*.09)+s);",
    " vec3 core=mix(c,vec3(1.,.98,.94),.55+.45*g)*smoothstep(1.05,.75,l);",
    " float cor=exp(-l*.65)*(.55+.3*n(vec2(atan(d.y,d.x)*3.+s,l-t*.25)))+.16/(1.+l*l*.06);return core+c*cor;}",
    "void main(){vec2 f=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y),o=f;f=look+(f-.5*res)/zm;vec2 uv=f/res;float m=min(res.x,res.y);vec2 q=(f-.5*res)/m;",
    // deep navy gradient, brightening to blue behind the hill
    " vec3 col=mix(vec3(.022,.024,.075),vec3(.045,.065,.18),smoothstep(.15,.65,uv.y));",
    " col=mix(col,vec3(.055,.14,.36),smoothstep(.55,.9,uv.y));",
    // domain-warped gas at two depths, with dark dust between
    " vec2 a=q*1.6+cam*.4;vec2 w=vec2(fbm(a+t*.006),fbm(a+5.2-t*.005));",
    " float gas=fbm(a*1.3+w*1.8+vec2(t*.004,0.));float band=exp(-pow((q.y-.22+q.x*.25+(w.x-.5)*.5)*2.6,2.));",
    " float dust=smoothstep(.45,.72,fbm(q*4.2+w*2.+cam+11.-t*.003));",
    " vec3 neb=mix(vec3(.05,.07,.22),vec3(.07,.2,.42),w.y);neb=mix(neb,vec3(.14,.1,.27),smoothstep(.5,.8,w.x)*.6);",
    " float dens=smoothstep(.35,.85,gas)*(.35+.9*band)*(1.-.6*dust);",
    // the two stars light the gas around them
    " vec2 d1=o-bb,d2=o-cf;vec3 lit=vec3(1.,.76,.42)*exp(-length(d1)/(m*.06))+vec3(.4,.62,1.)*exp(-length(d2)/(m*.06));",
    " col+=neb*dens*1.7+lit*(.09+1.1*dens*dens)*(1.-.5*dust);",
    // two far galaxies
    " for(int k=0;k<2;k++){vec2 c=k==0?vec2(.86,.43):vec2(.12,.27);vec2 e=(f-c*res-cam*m*.02)/m;float an=k==0?-.6:.5;",
    "  e=mat2(cos(an),sin(an),-sin(an),cos(an))*e;e.y*=3.2;float l=length(e)*(k==0?55.:80.);",
    "  col+=vec3(.32,.36,.55)*(exp(-l*l)*.5+exp(-l)*.18*(.7+.3*sin(atan(e.y,e.x)*2.-l*3.+t*.02)));}",
    " float veil=(1.-.7*dust*band)*(1.-.5*smoothstep(.7,.95,uv.y));",
    " col+=(stars(f+cam*m*.006+t*.12*px,9.,.72,.7)*(.4+.8*band)+stars(f+cam*m*.015+t*.25*px+31.,27.,.65,1.2)+stars(f+cam*m*.035+t*.45*px+77.,90.,.7,1.9))*veil;",
    " col+=sun(d1,m*.0065*sz,vec3(1.,.77,.44),1.)+sun(d2,m*.0055*sz,vec3(.45,.66,1.),9.);",
    // filmic shoulder on highlights only, then dither against banding
    " col=mix(col,1.-.25*exp(-(col-.75)*4.),step(.75,col));col*=1.-.22*dot(q,q)*(1.-uv.y);",
    " gl_FragColor=vec4(col+(h(f)-.5)/255.,1.);}"
  ].join("\n");

  function mount(parent) {
    var glc = document.createElement("canvas"), cv = document.createElement("canvas"), g = cv.getContext("2d");
    if (!g) return null;
    [glc, cv].forEach(function (c) {
      c.setAttribute("aria-hidden", "true"); c.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    });
    glc.style.background = "linear-gradient(#06061a,#0c1130 55%,#0e2358)";   // shown if WebGL is unavailable
    parent.insertBefore(cv, parent.firstChild); parent.insertBefore(glc, cv);

    var low = (navigator.deviceMemory || 8) <= 3;
    var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var scale = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5), dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 2);
    var gl = glc.getContext("webgl", { antialias: false, alpha: false }), U = null;
    var W, H, s, V = null, ground, tree, sprays, leaves, fire, raf = 0, last = 0, t0 = performance.now(), slow = 0, seed, flies, motes, sway;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    if (gl) {
      var prog = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS.replace(/OCT/g, low ? "3" : "5")]].forEach(function (p) {
        var sh = gl.createShader(p[0]); gl.shaderSource(sh, p[1]); gl.compileShader(sh); gl.attachShader(prog, sh);
      });
      gl.linkProgram(prog);
      if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        var loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        U = {};
        ["res", "cam", "bb", "cf", "t", "px", "zm", "sz", "look"].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
      }
    }

    // Ridge of the hill, traced from the artwork (x, y as fractions)
    var RIDGE = [[-0.05, 0.672], [0.08, 0.70], [0.17, 0.745], [0.28, 0.772], [0.41, 0.80], [0.54, 0.84], [0.68, 0.89], [0.82, 0.915], [1.05, 0.955]];
    function ridge(x) {
      var u = x / W, i = 1;
      while (i < RIDGE.length - 1 && RIDGE[i][0] < u) i++;
      var a = RIDGE[i - 1], b = RIDGE[i];
      return H * (a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]));
    }

    function size() {
      W = parent.clientWidth || innerWidth; H = parent.clientHeight || innerHeight;
      s = Math.min(W / 736, H / 832);
      glc.width = Math.round(W * scale); glc.height = Math.round(H * scale);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      seed = 23;
      scenery();
    }
    function canvasOf(wd, ht) {
      var c = document.createElement("canvas"); c.width = Math.ceil(wd * dpr); c.height = Math.ceil(ht * dpr);
      var x = c.getContext("2d"); x.scale(dpr, dpr); return { c: c, x: x, w: wd, h: ht };
    }
    function mix(a, b, u) { return a.map(function (v, i) { return v + (b[i] - v) * u; }); }
    function rgb(c, m) { return "rgb(" + Math.round(c[0] * m) + "," + Math.round(c[1] * m) + "," + Math.round(c[2] * m) + ")"; }
    function soil(u) { return u < 0.4 ? mix([31, 66, 66], [19, 46, 44], u / 0.4) : mix([19, 46, 44], [6, 17, 17], Math.min(1, (u - 0.4) / 0.6)); }
    function blade(x, b, dx) {
      x.moveTo(b.x, b.y); x.quadraticCurveTo(b.x + b.lean * 0.25, b.y - b.h * 0.6, b.x + b.lean + dx, b.y - b.h);
    }

    // One continuous turf, painted once: short blades on a jittered grid, back row to front, rooted in soil of the same hue.
    // It reaches past the left, right and bottom of the frame so the camera never finds an edge.
    function turf() {
      var x0 = -W * 0.3, x1 = W * 1.15, y0 = H * 0.6, y1 = H * 1.1, k = Math.max(0.9, Math.min(1.35, s));
      var L = canvasOf(x1 - x0, y1 - y0), x = L.x, X, i;
      L.x0 = x0; L.y0 = y0;
      x.translate(-x0, -y0);
      var top = H * 0.63, q = x.createLinearGradient(0, top, 0, H);
      [0, 0.2, 0.4, 0.7, 1].forEach(function (u) { q.addColorStop(u, rgb(soil(u), 1)); });
      x.fillStyle = q; x.beginPath(); x.moveTo(x0, y1);
      for (X = x0; X <= x1 + 6; X += 6) x.lineTo(X, ridge(X) + 1.5);
      x.lineTo(x1, y1); x.fill();
      sway = [[], [], [], []];
      x.lineCap = "round";
      var depth = y1 - H * 0.72, off = 0, row = 0;
      while (off < y1 - top) {
        var u = Math.min(1, off / depth), h = k * (3.4 + 5.6 * u), step = h * 0.36;
        var sets = [[], [], [], []];
        for (X = x0 + rnd() * step; X < x1; X += step) {
          var bx = X + (rnd() - 0.5) * step, by = ridge(bx) + off + (rnd() - 0.5) * h * 0.5 + 1.5;
          if (by > y1 + h) continue;
          // broad, soft tonal drift: organic without forming clumps
          var drift = Math.sin(bx * 0.021 + by * 0.037) * Math.sin(bx * 0.009 - by * 0.016 + 2);
          var v = Math.max(0, Math.min(3, Math.floor(rnd() * 3 + 0.5 + drift)));
          sets[v].push({ x: bx, y: by, h: h * (0.82 + 0.36 * rnd()), lean: (rnd() - 0.5) * h * 0.5 });
        }
        var tone = soil(Math.max(0, Math.min(1, (ridge(W * 0.5) + off - top) / (H - top))));
        x.lineWidth = k * (0.75 + 0.35 * u);
        for (i = 0; i < 4; i++) {
          x.strokeStyle = rgb(mix(tone, [62, 112, 88], 0.08 + 0.13 * i), 1);
          x.beginPath(); sets[i].forEach(function (b) { blade(x, b, 0); }); x.stroke();
          // a few of the same blades are redrawn each frame to stir in the breeze
          var every = row < 2 ? 3 : 41;
          for (var j = (row * 7 + i) % every; j < sets[i].length && sway[i].length < (low ? 300 : 800); j += every) {
            var b = sets[i][j];
            if (b.x > 0 && b.x < W && b.y < H) { b.c = x.strokeStyle; b.w = x.lineWidth; sway[i].push(b); }
          }
        }
        off += h * 0.3; row++;
      }
      return L;
    }
    function breeze(t) {
      sway.forEach(function (set) {
        for (var i = 0; i < set.length; i += 40) {            // small batches share a colour and a gust
          var b = set[i], d = Math.sin(t * 1.1 - b.x * 0.018) * 0.9 + Math.sin(t * 2.3 + i) * 0.35;
          g.strokeStyle = b.c; g.lineWidth = b.w; g.beginPath();
          for (var j = i; j < Math.min(i + 40, set.length); j++) blade(g, set[j], d);
          g.stroke();
        }
      });
    }

    // A leaf spray: a fine curved stem with alternate leaves. Its pivot (0,0) sits on the wood, so it stays attached as it stirs.
    function spray() {
      var len = 100, L = canvasOf(150, 120), x = L.x;
      L.ox = 16; L.oy = 60;
      x.translate(L.ox, L.oy);
      var pt = function (u) { return [len * u, 12 * u * u - 4 * u]; };
      x.strokeStyle = "#101716"; x.lineCap = "round"; x.lineWidth = 2.6;
      x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.5, -4, len, 8); x.stroke();
      for (var i = 0; i < 12; i++) {
        var u = 0.14 + 0.86 * (i / 11), p = pt(u), side = i % 2 ? 1 : -1, last = i === 11;
        var a = last ? 0.15 : side * (0.55 + 0.55 * rnd()), l = (27 + 13 * rnd()) * (1 - 0.22 * u), w = l * (0.36 + 0.08 * rnd());
        var lit = rnd(), hue = 128 + 34 * rnd();
        x.save(); x.translate(p[0], p[1]); x.rotate(a);
        var q = x.createLinearGradient(0, -w, 0, w);
        q.addColorStop(0, "hsl(" + hue + ",27%," + (17 + 11 * lit) + "%)");
        q.addColorStop(1, "hsl(" + (hue + 12) + ",30%," + (9 + 6 * lit) + "%)");
        x.fillStyle = q;
        x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.35, -w, l, 0); x.quadraticCurveTo(l * 0.45, w, 0, 0); x.fill();
        x.strokeStyle = "rgba(150,190,160,.16)"; x.lineWidth = 0.7; x.beginPath(); x.moveTo(1, 0); x.lineTo(l * 0.8, 0); x.stroke();
        x.restore();
      }
      return L;
    }

    // Boughs reaching in from a tree outside the frame. Every limb is one smooth tapering shape, and every
    // side branch starts at a point ON its parent's curve, narrower than the wood it leaves.
    function boughs() {
      var U = Math.min(W * 0.62, H * 0.44), bx = W, by = H * 0.2;
      var L = canvasOf(U * 1.5, U * 1.5);
      L.x0 = bx - U * 1.3; L.y0 = by - U * 0.6;
      var x = L.x; x.translate(-L.x0, -L.y0);
      leaves = [];
      var P = function (dx, dy) { return [bx + dx * U, by + dy * U]; };
      function at(c, u) {
        var v = 1 - u;
        return [0, 1].map(function (i) { return v * v * v * c[0][i] + 3 * v * v * u * c[1][i] + 3 * v * u * u * c[2][i] + u * u * u * c[3][i]; });
      }
      function angle(c, u) { var a = at(c, Math.max(0, u - 0.01)), b = at(c, Math.min(1, u + 0.01)); return Math.atan2(b[1] - a[1], b[0] - a[0]); }
      function width(w0, w1, u) { return w0 + (w1 - w0) * Math.pow(u, 0.8); }
      function wood(c, w0, w1) {
        var i, u, p, a, w, one = [], two = [], mid = [];
        for (i = 0; i <= 24; i++) {
          u = i / 24; p = at(c, u); a = angle(c, u) + Math.PI / 2; w = width(w0, w1, u) / 2;
          one.push([p[0] + Math.cos(a) * w, p[1] + Math.sin(a) * w]); two.push([p[0] - Math.cos(a) * w, p[1] - Math.sin(a) * w]); mid.push(p);
        }
        x.fillStyle = "#131316"; x.beginPath();
        one.concat(two.reverse()).forEach(function (q, j) { x[j ? "lineTo" : "moveTo"](q[0], q[1]); });
        x.fill();
        x.beginPath(); x.arc(mid[24][0], mid[24][1], w1 / 2, 0, TAU); x.fill();
        // grain and a soft cool light along the upper side
        x.lineCap = "round";
        [[0.28, "rgba(120,140,170,.22)", 0.2], [-0.05, "rgba(70,64,66,.28)", 0.12], [-0.3, "rgba(0,0,0,.4)", 0.16]].forEach(function (z) {
          for (var j = 0; j < 24; j++) {
            var wd = width(w0, w1, j / 24), o = z[0] * wd;
            x.strokeStyle = z[1]; x.lineWidth = Math.max(0.5, wd * z[2]);
            x.beginPath(); x.moveTo(mid[j][0], mid[j][1] - o); x.lineTo(mid[j + 1][0], mid[j + 1][1] - o); x.stroke();
          }
        });
      }
      function leafAt(p, a, size) { leaves.push({ x: p[0], y: p[1], a: a, k: U * size / 100, v: leaves.length % 3, p: rnd() * TAU }); }
      function limb(c, w0, w1, depth) {
        wood(c, w0, w1);
        var len = Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]), i;
        if (depth) {
          var n = depth > 1 ? 5 : 3, side = rnd() < 0.5 ? 1 : -1;
          for (i = 0; i < n; i++) {
            var u = 0.2 + 0.68 * (i + 0.2 + 0.6 * rnd()) / n, a0 = angle(c, u), p = at(c, u);
            side = -side;
            var a = a0 + side * (0.45 + 0.4 * rnd()), l = len * (0.5 - 0.24 * u) * (0.8 + 0.4 * rnd()), w = width(w0, w1, u) * 0.62;
            var c1 = [p[0] + Math.cos(a0 + side * 0.25) * l * 0.35, p[1] + Math.sin(a0 + side * 0.25) * l * 0.35];
            var e = [p[0] + Math.cos(a) * l, p[1] + Math.sin(a) * l + l * 0.1];
            var c2 = [(c1[0] + e[0]) / 2 + (rnd() - 0.5) * l * 0.15, (c1[1] + e[1]) / 2 - l * 0.06];
            limb([p, c1, c2, e], w, Math.max(0.8, w * 0.3), depth - 1);
          }
        }
        var tip = angle(c, 1);
        leafAt(c[3], tip, 0.13 + 0.03 * rnd());
        leafAt(at(c, 0.86), tip - 0.75, 0.12);
        leafAt(at(c, 0.74), tip + 0.8, 0.115);
        if (depth === 0) leafAt(at(c, 0.5), tip + (rnd() < 0.5 ? -1 : 1), 0.11);
      }
      // main bough, plus one lighter bough above and one drooping below, all rooted beyond the right edge
      limb([P(0.16, 0.06), P(-0.14, 0.02), P(-0.34, -0.1), P(-0.66, -0.02)], U * 0.075, U * 0.009, 2);
      limb([P(0.14, -0.16), P(-0.04, -0.22), P(-0.2, -0.36), P(-0.42, -0.34)], U * 0.038, U * 0.006, 1);
      limb([P(0.15, 0.14), P(-0.03, 0.15), P(-0.16, 0.2), P(-0.3, 0.35)], U * 0.032, U * 0.005, 1);
      return L;
    }
    function foliage(t) {
      leaves.forEach(function (f) {
        var c = sprays[f.v];
        g.save(); g.translate(f.x, f.y);
        g.rotate(f.a + 0.035 * Math.sin(t * 0.9 + f.p) + 0.015 * Math.sin(t * 2.1 + f.p * 3));
        g.scale(f.k, f.k); g.drawImage(c.c, -c.ox, -c.oy, c.w, c.h); g.restore();
      });
    }

    function scenery() {
      ground = turf();
      var fx = W * 0.255 + 118 * s; fire = { x: fx, y: ridge(fx) + 9 * s };
      var k = Math.max(s, 0.55);
      flies = Array.from({ length: low ? 18 : 30 }, function () {
        var d = rnd();
        return { x: W * 0.27 + (rnd() - 0.5) * 340 * k, y: ridge(W * 0.27) - (rnd() * 120 - 35) * k, r: (0.6 + 1.1 * d) * k, d: d, p: rnd() * TAU, w: 0.2 + 0.5 * rnd() };
      });
      motes = Array.from({ length: low ? 16 : 34 }, function () { return { x: rnd() * W, y: H * (0.55 + 0.4 * rnd()), p: rnd() * TAU, w: 0.4 + rnd() }; });
      sprays = [spray(), spray(), spray()];
      tree = boughs();
    }
    function halo(x, y, r, rgb, a) {
      var q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, "rgba(" + rgb + "," + a + ")"); q.addColorStop(1, "rgba(" + rgb + ",0)");
      g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    function grass(c, x, y, k, t, p) {
      var wind = 0.07 * Math.sin(t * 0.8 - x * 0.012 + p * 0.3) + 0.035 * Math.sin(t * 1.9 + p);
      g.save(); g.translate(x, y); g.transform(1, 0, wind, 1, 0, 0);
      g.drawImage(c.c, -30 * k, -44 * k, 60 * k, 44 * k); g.restore();
    }
    function campfire(t) {
      var k = Math.max(s, 0.55) * 1.15, fl = 1 + 0.08 * Math.sin(t * 9.1) + 0.05 * Math.sin(t * 15.7);
      g.save(); g.translate(fire.x, fire.y); g.scale(k, k);
      g.strokeStyle = "#1c100c"; g.lineWidth = 4; g.lineCap = "round";
      g.beginPath(); g.moveTo(-13, 1); g.lineTo(11, -4); g.moveTo(-11, -4); g.lineTo(13, 1); g.stroke();
      g.globalCompositeOperation = "lighter";
      [["214,82,30", 10, 27], ["255,148,44", 7, 20], ["255,218,130", 4, 12]].forEach(function (c, i) {
        var h = c[2] * (fl + 0.1 * Math.sin(t * (6 + i * 2.3) + i)), tip = Math.sin(t * (4.3 + i) + i * 2) * 3.5;
        g.fillStyle = "rgba(" + c[0] + ",.68)"; g.beginPath(); g.moveTo(-c[1], -2);
        g.bezierCurveTo(-c[1], -h * 0.45, tip - 1, -h * 0.55, tip, -h); g.bezierCurveTo(tip * 0.3 + 3, -h * 0.55, c[1], -h * 0.4, c[1], -2);
        g.quadraticCurveTo(0, 3, -c[1], -2); g.fill();
      });
      for (var i = 0; i < 12; i++) {                          // embers
        var u = (t * (0.16 + (i % 5) * 0.035) + i * 0.618) % 1;
        g.fillStyle = "rgba(255,170,80," + 0.8 * (1 - u) + ")";
        g.fillRect(Math.sin(i * 7 + u * 5) * (3 + 10 * u), -12 - 46 * u, 1.2, 1.2);
      }
      halo(0, -9, 38, "255,140,50", 0.15 * fl); g.restore();
      return fl;
    }

    function path(pts, dx, dy) {
      g.beginPath();
      pts.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](dx + p[0], dy + p[1]); });
      g.closePath(); g.fill();
    }
    function oval(x, y, a, b, r) { g.beginPath(); g.ellipse(x, y, a, b, r || 0, 0, TAU); g.fill(); }
    // Seen from behind, watching the same sky: units are artwork pixels, origin at the man's feet
    function company(t) {
      var b = Math.sin(t * 1.1) * 0.6;
      g.save(); g.translate(W * 0.255, ridge(W * 0.255) + 5 * s); g.scale(s * 1.08, s * 1.08);
      function figures() {
        // man: legs, coat, arms at his sides, back of the head
        path([[-9, 1], [-8, -44], [8, -44], [9, 3], [3, 3], [0, -34], [-3, 1]], 0, 0);
        path([[-10, -40], [-13, -74], [-9, -82], [-3, -85], [3, -85], [9, -82], [13, -74], [10, -40]], 0, b * 0.4);
        path([[-12, -78], [-16, -48], [-12, -47], [-9, -70]], 0, b); path([[12, -78], [16, -48], [12, -47], [9, -70]], 0, b);
        oval(0, -93 + b, 7, 8.5); g.fillRect(-3, -87 + b, 6, 5);
        // woman: seated, long hair down her back
        path([[25, 7], [29, -8], [31, -26], [38, -32], [48, -32], [55, -26], [57, -8], [62, 9], [44, 11]], 0, b * 0.3);
        oval(43, -40 + b, 7, 8);
        path([[36, -42], [34, -18], [43, -13], [52, -18], [50, -42]], 0, b);
        // two dogs sitting, ears up, tails on the grass
        [[-30, 2, 1], [-15, 9, 0.8]].forEach(function (d) {
          var x = d[0], y = d[1], k = d[2];
          oval(x, y - 9 * k, 8 * k, 11 * k); oval(x, y - 23 * k, 5.5 * k, 6 * k);
          path([[-5, -25], [-4, -34], [-1, -27]].map(function (p) { return [p[0] * k, p[1] * k]; }), x, y);
          path([[5, -25], [4, -34], [1, -27]].map(function (p) { return [p[0] * k, p[1] * k]; }), x, y);
          oval(x - 8 * k + Math.sin(t * 2.3 + x) * 1.5, y, 7 * k, 2 * k, 0.25);
        });
      }
      g.fillStyle = "#5f86bd"; g.save(); g.translate(0, -1.2); figures(); g.restore();   // cool rim light
      g.fillStyle = "rgba(214,120,62," + (0.5 + 0.06 * Math.sin(t * 7.3)) + ")"; g.save(); g.translate(1.5, -0.2); figures(); g.restore();
      g.fillStyle = "#050916"; figures();
      g.restore();
    }

    // light with a long, soft tail; flat < 1 lays it along the ground
    function pool(x, y, r, flat, rgbs, a) {
      g.save(); g.translate(x, y); g.scale(1, flat);
      var q = g.createRadialGradient(0, 0, 0, 0, 0, r);
      [1, 0.72, 0.42, 0.2, 0.07, 0].forEach(function (v, i) { q.addColorStop(i / 5, "rgba(" + rgbs + "," + a * v + ")"); });
      g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
    }
    function land(t) {
      var k = Math.max(s, 0.55), lf = 1 + 0.045 * Math.sin(t * 7.1) + 0.025 * Math.sin(t * 12.7);
      g.drawImage(ground.c, ground.x0, ground.y0, ground.w, ground.h);
      breeze(t);
      g.globalCompositeOperation = "source-atop";             // firelight rests on ground and blades only
      pool(fire.x, fire.y, 330 * k * lf, 0.5, "255,150,72", 0.3);
      pool(fire.x, fire.y, 110 * k * lf, 0.55, "255,168,84", 0.38);
      g.globalCompositeOperation = "destination-over";        // haze behind the ridge joins land to sky
      pool(W * 0.42, H * 0.8, W * 0.85, 0.34, "92,118,188", 0.2);
      pool(fire.x, fire.y - 10, 190 * k, 0.6, "214,128,92", 0.1 * lf);
      g.globalCompositeOperation = "source-over";
      company(t);
      campfire(t);
      g.globalCompositeOperation = "lighter";                 // warm air around the flame
      pool(fire.x, fire.y - 14 * k, 120 * k * lf, 0.8, "255,146,66", 0.09);
      motes.forEach(function (m) {
        var x = m.x + Math.sin(t * 0.07 * m.w + m.p) * 34, y = m.y + Math.sin(t * 0.11 * m.w + m.p * 2) * 18;
        g.fillStyle = "rgba(255,226,182," + 0.22 * Math.max(0, Math.sin(t * 0.25 * m.w + m.p * 3)) + ")";
        g.fillRect(x, y, 1.3, 1.3);
      });
      g.globalCompositeOperation = "source-over";
      flies.forEach(function (f) {
        var x = f.x + (Math.sin(t * f.w + f.p) * 14 + Math.sin(t * f.w * 2.7 + f.p * 3) * 5) * (0.4 + f.d);
        var y = f.y + Math.cos(t * f.w * 0.8 + f.p * 2) * 9 * (0.4 + f.d);
        var a = (0.25 + 0.75 * f.d) * Math.max(0, 0.45 + 0.55 * Math.sin(t * (0.5 + f.w) + f.p * 5));
        halo(x, y, f.r * 5, "255,190,80", 0.28 * a);
        g.globalAlpha = a; g.fillStyle = "#ffe29a"; oval(x, y, f.r * 0.7, f.r * 0.7); g.globalAlpha = 1;
      });
      g.save(); g.translate(W * 1.1, H * 0.2); g.rotate(0.006 * Math.sin(t * 0.5) + 0.003 * Math.sin(t * 1.4)); g.translate(-W * 1.1, -H * 0.2);
      g.drawImage(tree.c, tree.x0, tree.y0, tree.w, tree.h); foliage(t); g.restore();
    }

    function spec() { return typeof BIN !== "undefined" ? BIN : { bb: { R: 216, ph: 0 }, cf: { R: 259, ph: Math.PI } }; }
    function skyScale() { var B = spec(); return Math.min(W, H) * 0.032 / Math.max(B.bb.R, B.cf.R); }
    function orbit(t) {
      var B = spec(), k = skyScale(), th = typeof binaryTheta === "function" ? binaryTheta(Date.now()) : t * 0.12;
      return [B.bb, B.cf].map(function (b) {
        var p = typeof binaryOrbitPoint === "function" ? binaryOrbitPoint(b.R, th + b.ph, 0, 0)
          : { x: Math.cos(th + b.ph) * b.R, y: Math.sin(th + b.ph) * b.R * 0.8 };
        return { x: W * 0.4 + p.x * k, y: H * 0.37 + p.y * k };
      });
    }
    function sky(t) {
      if (!U) return;
      var camX = still ? 0 : Math.sin(t * 0.031), camY = still ? 0 : Math.sin(t * 0.023) * 0.5;
      gl.viewport(0, 0, glc.width, glc.height);
      gl.uniform2f(U.res, glc.width, glc.height); gl.uniform2f(U.cam, camX * 0.12, camY * 0.12);
      gl.uniform1f(U.t, t % 3600); gl.uniform1f(U.px, scale);
      var p = V ? V.stars : orbit(t);
      gl.uniform2f(U.bb, p[0].x * scale, p[0].y * scale); gl.uniform2f(U.cf, p[1].x * scale, p[1].y * scale);
      gl.uniform1f(U.zm, V ? V.skyZoom : 1); gl.uniform1f(U.sz, V ? V.size : 1);
      gl.uniform2f(U.look, (V ? V.look.x : W / 2) * scale, (V ? V.look.y : H / 2) * scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function draw(now) {
      if (!still) raf = requestAnimationFrame(draw);
      if (!still && now - last < 32) return;               // 30 fps ceiling
      // sustained missed frames: trade sky resolution for smoothness
      if (last && now - last > 55) slow++; else if (slow) slow--;
      if (slow > 30 && scale > 0.6) { scale = Math.max(0.6, scale * 0.75); slow = 0; glc.width = Math.round(W * scale); glc.height = Math.round(H * scale); }
      last = now;
      var t = still ? 8 : (now - t0) / 1000;
      sky(t);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
      // the camera: "look" is the scene point at the middle of the screen
      var z = V ? V.zoom : 1, lx = V ? V.look.x : W / 2, ly = V ? V.look.y : H / 2;
      g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - lx * z), dpr * (H / 2 - ly * z));
      land(t);
    }

    function redraw() { size(); last = 0; if (still) draw(performance.now()); }
    window.addEventListener("resize", redraw);
    size(); draw(performance.now());
    return {
      anchors: ANCHORS,
      stars: function () { return orbit((performance.now() - t0) / 1000); },
      skyScale: skyScale,
      // camera control for arrival and for the flight home: nothing in the scene is moved, only the viewpoint
      view: function (v) {
        V = v;
        if (!v) { last = 0; return; }
        cv.style.opacity = v.land; glc.style.opacity = v.fade;
        if (v.fade < 1) glc.style.background = "none";
        last = 0;
      },
      destroy: function () {
        cancelAnimationFrame(raf); window.removeEventListener("resize", redraw);
        var x = gl && gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext();
        glc.remove(); cv.remove();
      }
    };
  }
  window.ChrSky = { mount: mount };
})();
