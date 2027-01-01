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
    "uniform vec2 res,cam,bb,cf;uniform float t,px,zm,sz;uniform vec2 foc;",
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
    "void main(){vec2 f=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y),o=f;f=foc+(f-foc)/zm;vec2 uv=f/res;float m=min(res.x,res.y);vec2 q=(f-.5*res)/m;",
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
    var W, H, s, V = null, clumps, tree, fire, raf = 0, last = 0, t0 = performance.now(), slow = 0, seed, flies, blades;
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
        ["res", "cam", "bb", "cf", "t", "px", "zm", "sz", "foc"].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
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
    // a soft tuft: curved, tapering blades with rounded tips
    function tuft(dark) {
      var L = canvasOf(60, 44), x = L.x;
      for (var i = 0; i < 22; i++) {
        var by = 44 - rnd() * 9, bx = 30 + (rnd() - 0.5) * 30, h = 12 + 26 * rnd(), lean = (rnd() - 0.65) * 30, tx = bx + lean, ty = by - h * (1 - Math.abs(lean) / 70), wd = 0.7 + rnd();
        x.fillStyle = dark ? "#04070f" : "hsl(" + (188 + 32 * rnd()) + "," + (36 + 22 * rnd()) + "%," + (12 + 22 * rnd() * h / 38) + "%)";
        x.beginPath(); x.moveTo(bx - wd, by); x.quadraticCurveTo(bx + lean * 0.2 - wd * 0.6, by - h * 0.75, tx, ty);
        x.quadraticCurveTo(tx + 0.8, ty - 0.3, tx + 0.7, ty + 0.7); x.quadraticCurveTo(bx + lean * 0.3 + wd, by - h * 0.6, bx + wd, by); x.fill();
      }
      return L;
    }
    function leaf(x, px, py, a, l) {
      x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = "hsl(" + (150 + 50 * rnd()) + ",30%," + (5 + 9 * rnd()) + "%)";
      x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.45, -l * 0.34, l, l * 0.04); x.quadraticCurveTo(l * 0.5, l * 0.3, 0, 0); x.fill(); x.restore();
    }
    // recursive, drooping limb: uneven angles, tapering wood, clustered leaves
    function limb(x, px, py, a, len, wd, depth) {
      var bend = (rnd() - 0.5) * 0.5 - 0.06, ex = px + Math.cos(a + bend) * len, ey = py + Math.sin(a + bend) * len;
      var mx = px + Math.cos(a) * len * 0.55, my = py + Math.sin(a) * len * 0.55;
      x.strokeStyle = "#070a14"; x.lineCap = "round";
      x.lineWidth = wd; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(mx, my, (mx + ex) / 2, (my + ey) / 2); x.stroke();
      x.lineWidth = wd * 0.7; x.beginPath(); x.moveTo((mx + ex) / 2, (my + ey) / 2); x.lineTo(ex, ey); x.stroke();
      if (depth < 3) for (var i = 0; i < 14; i++) {
        var u = 0.25 + 0.8 * rnd();
        leaf(x, px + (ex - px) * u, py + (ey - py) * u, a + (rnd() - 0.5) * 3, len * (0.14 + 0.16 * rnd()));
      }
      if (depth) [0.4, 0.7, 1].forEach(function (u, i) {
        limb(x, px + (ex - px) * u, py + (ey - py) * u, a + (i === 2 ? 0 : i ? 0.65 : -0.75) + (rnd() - 0.5) * 0.5, len * (0.5 + 0.2 * rnd()), wd * 0.5, depth - 1);
      });
    }
    function scenery() {
      clumps = [0, 1, 2, 3, 4].map(function () { return tuft(false); }).concat([tuft(true), tuft(true)]);
      var k = Math.max(s, 0.55);
      blades = Array.from({ length: low ? 500 : 1200 }, function () {
        var x = rnd() * W, d = Math.pow(rnd(), 1.5), top = ridge(x);
        return { x: x, y: top + 3 + d * (H - top), k: k * (0.5 + 0.4 * rnd() + 0.5 * d), v: Math.floor(rnd() * 5), p: rnd() * TAU };
      }).sort(function (a, b) { return a.y - b.y; });
      var fx = W * 0.255 + 118 * s; fire = { x: fx, y: ridge(fx) + 9 * s };
      flies = Array.from({ length: low ? 18 : 30 }, function () {
        var d = rnd();
        return { x: W * 0.27 + (rnd() - 0.5) * 300 * k, y: ridge(W * 0.27) - (rnd() * 110 - 20) * k, r: (0.6 + 1.3 * d) * k, d: d, p: rnd() * TAU, w: 0.2 + 0.5 * rnd() };
      });
      var R = Math.min(W * 0.46, H * 0.34);
      tree = canvasOf(R * 1.5, R * 1.5);
      var ox = tree.w + 8, oy = tree.h * 0.42;
      limb(tree.x, ox, oy, Math.PI * 1.03, R * 0.46, R * 0.035, 3);
      limb(tree.x, ox, oy - R * 0.3, Math.PI * 1.13, R * 0.34, R * 0.022, 2);
      limb(tree.x, ox, oy + R * 0.16, Math.PI * 0.9, R * 0.3, R * 0.018, 2);
      tree.x.globalCompositeOperation = "source-atop";       // faint firelight from below
      var q = tree.x.createLinearGradient(0, tree.h, tree.w * 0.6, tree.h * 0.3);
      q.addColorStop(0, "rgba(190,110,55,.3)"); q.addColorStop(1, "rgba(190,110,55,0)");
      tree.x.fillStyle = q; tree.x.fillRect(0, 0, tree.w, tree.h);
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
        g.fillStyle = "rgba(" + c[0] + ",.8)"; g.beginPath(); g.moveTo(-c[1], -2);
        g.bezierCurveTo(-c[1], -h * 0.45, tip - 1, -h * 0.55, tip, -h); g.bezierCurveTo(tip * 0.3 + 3, -h * 0.55, c[1], -h * 0.4, c[1], -2);
        g.quadraticCurveTo(0, 3, -c[1], -2); g.fill();
      });
      for (var i = 0; i < 12; i++) {                          // embers
        var u = (t * (0.16 + (i % 5) * 0.035) + i * 0.618) % 1;
        g.fillStyle = "rgba(255,170,80," + 0.8 * (1 - u) + ")";
        g.fillRect(Math.sin(i * 7 + u * 5) * (3 + 10 * u), -12 - 46 * u, 1.2, 1.2);
      }
      halo(0, -9, 30, "255,140,50", 0.2 * fl); g.restore();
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
      g.fillStyle = "#050916"; figures();
      g.restore();
    }

    function land(t) {
      var i, x, top = ridge(0);
      var q = g.createLinearGradient(0, top, W * 0.25, H);
      q.addColorStop(0, "#17395c"); q.addColorStop(0.3, "#122a43"); q.addColorStop(0.65, "#0d1530"); q.addColorStop(1, "#050715");
      g.fillStyle = q; g.beginPath(); g.moveTo(0, H);
      for (x = 0; x <= W + 8; x += 8) g.lineTo(x, ridge(x));
      g.lineTo(W, H); g.fill();
      blades.forEach(function (b) { grass(clumps[b.v], b.x, b.y, b.k, t, b.p); });
      company(t);
      [-20, -8, 14, 22].forEach(function (o, i) { grass(clumps[i], fire.x + o * s, fire.y + 5 * s, Math.max(s, 0.55) * 0.5, t, i); });
      // firelight falls only on what is already painted: ground, grass, figures
      var lf = 1 + 0.07 * Math.sin(t * 9.1) + 0.04 * Math.sin(t * 15.7);
      g.globalCompositeOperation = "source-atop";
      halo(fire.x, fire.y, 130 * Math.max(s, 0.55) * lf, "255,138,58", 0.46);
      g.globalCompositeOperation = "source-over";
      campfire(t);
      flies.forEach(function (f) {
        var x = f.x + (Math.sin(t * f.w + f.p) * 14 + Math.sin(t * f.w * 2.7 + f.p * 3) * 5) * (0.4 + f.d);
        var y = f.y + Math.cos(t * f.w * 0.8 + f.p * 2) * 9 * (0.4 + f.d);
        var a = (0.25 + 0.75 * f.d) * Math.max(0, 0.45 + 0.55 * Math.sin(t * (0.5 + f.w) + f.p * 5));
        halo(x, y, f.r * 4, "255,190,80", 0.3 * a);
        g.globalAlpha = a; g.fillStyle = "#ffe29a"; oval(x, y, f.r * 0.7, f.r * 0.7); g.globalAlpha = 1;
      });
      for (var i = 0; i < 9; i++) grass(clumps[5 + i % 2], W * (0.64 + 0.05 * i), H + 6, Math.max(s, 0.55) * (1.7 + (i * 0.618) % 1), t, i * 2);
      g.save(); g.translate(W, H * 0.4); g.rotate(0.012 * Math.sin(t * 0.6) + 0.006 * Math.sin(t * 1.7));
      g.drawImage(tree.c, -tree.w, -tree.h * 0.42, tree.w, tree.h); g.restore();
    }

    function orbit(t) {
      var th = typeof binaryTheta === "function" ? binaryTheta(Date.now()) : t * 0.12;
      var B = typeof BIN !== "undefined" ? BIN : { bb: { R: 0.8, ph: 0 }, cf: { R: 1, ph: Math.PI } };
      var R = Math.min(W, H) * 0.032 / Math.max(B.bb.R, B.cf.R);
      return [B.bb, B.cf].map(function (b) {
        return { x: W * 0.4 + Math.cos(th + b.ph) * b.R * R, y: H * 0.37 + Math.sin(th + b.ph) * b.R * R * 0.46 };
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
      gl.uniform1f(U.zm, V ? V.zoom : 1); gl.uniform1f(U.sz, V ? V.size : 1);
      gl.uniform2f(U.foc, (V ? V.fx : 0) * scale, (V ? V.fy : 0) * scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function draw(now) {
      if (!still) raf = requestAnimationFrame(draw);
      if (!still && now - last < 32) return;               // 30 fps ceiling
      // sustained missed frames: trade sky resolution for smoothness
      if (last && now - last > 55) slow++; else if (slow) slow--;
      if (slow > 30 && scale > 0.6) { scale = Math.max(0.6, scale * 0.75); slow = 0; size(); }
      last = now;
      var t = still ? 8 : (now - t0) / 1000;
      sky(t);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      land(t);
    }

    function redraw() { size(); last = 0; if (still) draw(performance.now()); }
    window.addEventListener("resize", redraw);
    size(); draw(performance.now());
    return {
      anchors: ANCHORS,
      stars: function () { return orbit((performance.now() - t0) / 1000); },
      // camera override for the flight home: the land sweeps past as the sky is entered
      view: function (v) {
        V = v;
        cv.style.transformOrigin = (v.fx - v.dx) + "px " + (v.fy - v.dy) + "px";
        cv.style.transform = "translate(" + v.dx + "px," + v.dy + "px) scale(" + (1 + (v.zoom - 1) * 2) + ")";
        cv.style.opacity = Math.max(0, 1 - (v.zoom - 1) * 0.7); glc.style.opacity = v.fade;
        glc.style.background = "none"; last = 0;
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
