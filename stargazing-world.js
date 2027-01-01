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
    "uniform vec2 res,cam,bb,cf;uniform float t,px;",
    "float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
    "float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}",
    "float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}",
    // one depth layer of stars: jittered grid, each with its own size, tint and twinkle
    "vec3 stars(vec2 q,float cell,float keep,float size){q/=cell*px;vec2 i=floor(q),f=fract(q);float k=h(i+7.1);if(k<keep)return vec3(0);",
    " vec2 o=.2+.6*vec2(h(i+1.3),h(i+2.9));float d=length(f-o)*cell,m=pow(h(i+4.7),5.),r=size*(.45+1.3*m);",
    " float tw=.75+.25*sin(t*(.3+1.4*h(i+8.))+k*60.);vec3 c=mix(vec3(.72,.82,1.),vec3(1.,.9,.72),step(.86,h(i+3.3)));",
    " return c*tw*(.3+.9*m)*(smoothstep(r,0.,d)+m*.2*exp(-d/(r*2.5)));}",
    // a sun: granulated core, soft corona, faint breathing
    "vec3 sun(vec2 d,float r,vec3 c,float s){float l=length(d)/r;float g=n(d/r*4.+vec2(t*.12,-t*.09)+s);",
    " vec3 core=mix(c,vec3(1.,.98,.94),.55+.45*g)*smoothstep(1.05,.75,l);",
    " float cor=exp(-l*.65)*(.55+.3*n(vec2(atan(d.y,d.x)*3.+s,l-t*.25)))+.16/(1.+l*l*.06);return core+c*cor;}",
    "void main(){vec2 f=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y),uv=f/res;float m=min(res.x,res.y);vec2 q=(f-.5*res)/m;",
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
    " vec2 d1=f-bb,d2=f-cf;vec3 lit=vec3(1.,.76,.42)*exp(-length(d1)/(m*.16))+vec3(.4,.62,1.)*exp(-length(d2)/(m*.16));",
    " col+=neb*dens*1.7+lit*(.09+1.1*dens*dens)*(1.-.5*dust);",
    // two far galaxies
    " for(int k=0;k<2;k++){vec2 c=k==0?vec2(.86,.43):vec2(.12,.27);vec2 e=(f-c*res-cam*m*.02)/m;float an=k==0?-.6:.5;",
    "  e=mat2(cos(an),sin(an),-sin(an),cos(an))*e;e.y*=3.2;float l=length(e)*(k==0?55.:80.);",
    "  col+=vec3(.32,.36,.55)*(exp(-l*l)*.5+exp(-l)*.18*(.7+.3*sin(atan(e.y,e.x)*2.-l*3.+t*.02)));}",
    " float veil=(1.-.7*dust*band)*(1.-.5*smoothstep(.7,.95,uv.y));",
    " col+=(stars(f+cam*m*.006+t*.12*px,9.,.72,.7)*(.4+.8*band)+stars(f+cam*m*.015+t*.25*px+31.,27.,.65,1.2)+stars(f+cam*m*.035+t*.45*px+77.,90.,.7,1.9))*veil;",
    " col+=sun(d1,m*.021,vec3(1.,.77,.44),1.)+sun(d2,m*.018,vec3(.45,.66,1.),9.);",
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
    var W, H, s, raf = 0, last = 0, t0 = performance.now(), slow = 0, seed, flies, blades;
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
        ["res", "cam", "bb", "cf", "t", "px"].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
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
      flies = Array.from({ length: low ? 45 : 110 }, function () {
        var x = rnd() * W * 0.8;
        return { x: x, y: ridge(x) + (rnd() * rnd() * 60 - 14) * s, r: (0.5 + 1.3 * rnd()) * Math.max(s, 0.6), p: rnd() * TAU, w: 0.25 + rnd(), warm: rnd() > 0.35 };
      });
      blades = Array.from({ length: low ? 450 : 1100 }, function () {
        var x = rnd() * W, d = Math.pow(rnd(), 1.7), top = ridge(x);
        return { x: x, y: top + d * (H - top), l: (9 + 22 * rnd()) * Math.max(s, 0.55), d: d, p: rnd() * TAU };
      });
    }

    function path(pts, dx, dy) {
      g.beginPath();
      pts.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](dx + p[0], dy + p[1]); });
      g.closePath(); g.fill();
    }
    function oval(x, y, a, b, r) { g.beginPath(); g.ellipse(x, y, a, b, r || 0, 0, TAU); g.fill(); }
    // Man standing, woman reclining, two dogs: units are artwork pixels, origin at the man's feet
    function company(t) {
      var breath = Math.sin(t * 1.1) * 0.6;
      g.save(); g.translate(W * 0.255, ridge(W * 0.255) + 5 * s); g.scale(s * 1.08, s * 1.08);
      g.fillStyle = "#050a18";
      path([[-8, 0], [-5, -42], [-11, -44], [-12, -76], [-6, -86], [4, -85], [8, -72], [10, -46], [5, -40], [7, 0], [2, 0], [-1, -34], [-3, 0]], 0, breath * 0.3);
      oval(-2, -94 + breath, 6.5, 8, -0.25);
      path([[22, 2], [26, -24], [33, -32], [41, -28], [45, -12], [66, -2], [68, 4], [40, 1]], 0, 0);
      oval(36, -38 + breath, 6, 7, -0.4); path([[37, -45], [45, -36], [43, -20], [35, -31]], 0, breath);
      g.fillStyle = "#d9c3a5"; oval(1, -95 + breath, 2.4, 5, -0.35); oval(33, -40 + breath, 2.2, 4.6, -0.5);
      // dark dog, head raised; pale dog sitting
      g.fillStyle = "#070b17"; oval(-36, -6, 17, 8, -0.15); path([[-28, -10], [-22, -27], [-18, -36], [-16, -27], [-9, -24], [-18, -18], [-21, -5]], 0, 0);
      g.fillRect(-46, -3, 3, 12); g.fillRect(-27, -3, 3, 12);
      g.strokeStyle = "#070b17"; g.lineWidth = 3; g.beginPath(); g.moveTo(-50, -8); g.quadraticCurveTo(-64, -8, -62, -18 + Math.sin(t * 2.3) * 3); g.stroke();
      g.fillStyle = "#6f7f9e"; oval(-16, 5, 10, 11, 0.4); oval(-9, -8, 6, 6); path([[-12, -11], [-11, -20], [-7, -13]], 0, 0);
      g.fillStyle = "#232c45"; oval(-20, 8, 6, 8, 0.6);
      g.restore();
    }

    function land(t) {
      var i, x, top = ridge(0);
      var q = g.createLinearGradient(0, top, W * 0.25, H);
      q.addColorStop(0, "#17395c"); q.addColorStop(0.3, "#122a43"); q.addColorStop(0.65, "#0d1530"); q.addColorStop(1, "#050715");
      g.fillStyle = q; g.beginPath(); g.moveTo(0, H);
      for (x = 0; x <= W + 8; x += 8) g.lineTo(x, ridge(x));
      g.lineTo(W, H); g.fill();
      g.lineCap = "round";
      blades.forEach(function (b, i) {
        var wind = Math.sin(t * 0.7 - b.x * 0.012 + b.p * 0.4) + 0.4 * Math.sin(t * 1.9 + b.p);
        var lit = (1 - b.d) * (1 - 0.6 * b.x / W);
        g.strokeStyle = i % 7 ? "rgba(" + (i % 3 ? "44,118,160," : "66,140,120,") + (0.1 + 0.55 * lit) + ")" : "rgba(130,190,240," + 0.6 * lit + ")";
        g.lineWidth = i % 5 ? 1 : 1.8;
        g.beginPath(); g.moveTo(b.x, b.y + 3);
        g.quadraticCurveTo(b.x - b.l * 0.3, b.y - b.l * 0.35, b.x - b.l * (0.95 - 0.12 * wind), b.y - b.l * (0.38 + 0.07 * wind)); g.stroke();
      });
      company(t);
      flies.forEach(function (f) {
        g.globalAlpha = Math.max(0, 0.35 + 0.55 * Math.sin(t * f.w + f.p));
        g.fillStyle = f.warm ? "#f1dfa0" : "#9fd0ff";
        oval(f.x + Math.sin(t * 0.23 * f.w + f.p) * 7, f.y + Math.cos(t * 0.31 * f.w + f.p * 2) * 4, f.r, f.r);
      });
      // tall silhouetted grass, near the viewer
      g.globalAlpha = 1; g.strokeStyle = "#03040d";
      for (i = 0; i < 26; i++) {
        x = W * (0.6 + 0.44 * ((i * 0.618) % 1));
        var len = H * (0.07 + 0.15 * ((i * 0.381) % 1)), sway = Math.sin(t * (0.5 + (i % 5) * 0.07) + i * 1.9) * len * 0.05;
        g.lineWidth = 1 + (i % 4) * 0.8; g.beginPath(); g.moveTo(x, H + 8);
        g.quadraticCurveTo(x + len * 0.08, H - len * 0.7, x + len * 0.55 + sway, H - len + sway); g.stroke();
      }
    }

    // The painted comet: scenery only, it barely drifts and is never spawned or broken
    function comet(t) {
      var x = W * (0.505 + 0.006 * Math.sin(t * 0.05)), y = H * (0.168 - 0.002 * Math.sin(t * 0.05));
      var ex = x + W * 0.3, ey = y - H * 0.108;
      var q = g.createLinearGradient(x, y, ex, ey);
      q.addColorStop(0, "rgba(215,236,255,.9)"); q.addColorStop(0.2, "rgba(120,180,240,.4)"); q.addColorStop(1, "rgba(90,140,220,0)");
      g.fillStyle = q;
      path([[x - 3 * s, y - 3 * s], [x + W * 0.15, y - H * 0.066], [ex, ey], [x + 4 * s, y + 5 * s]], 0, 0);
      g.save(); g.translate(x + 8 * s, y - 3 * s); g.rotate(-0.42);
      g.shadowColor = "#bfe0ff"; g.shadowBlur = 16; g.fillStyle = "#f4faff"; oval(0, 0, 17 * s, 3.6 * s); g.restore();
    }

    function sky(t) {
      if (!U) return;
      var th = typeof binaryTheta === "function" ? binaryTheta(Date.now()) : t * 0.12;
      var B = typeof BIN !== "undefined" ? BIN : { bb: { R: 0.8, ph: 0 }, cf: { R: 1, ph: Math.PI } };
      var cx = W * 0.4, cy = H * 0.37, R = Math.min(W, H) * 0.085 / Math.max(B.bb.R, B.cf.R);
      var camX = still ? 0 : Math.sin(t * 0.031), camY = still ? 0 : Math.sin(t * 0.023) * 0.5;
      gl.viewport(0, 0, glc.width, glc.height);
      gl.uniform2f(U.res, glc.width, glc.height); gl.uniform2f(U.cam, camX * 0.12, camY * 0.12);
      gl.uniform1f(U.t, t % 3600); gl.uniform1f(U.px, scale);
      [["bb", B.bb], ["cf", B.cf]].forEach(function (b) {
        var a = th + b[1].ph, r = b[1].R * R;
        gl.uniform2f(U[b[0]], (cx + Math.cos(a) * r) * scale, (cy + Math.sin(a) * r * 0.46) * scale);
      });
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
      comet(t); land(t);
    }

    function redraw() { size(); last = 0; if (still) draw(performance.now()); }
    window.addEventListener("resize", redraw);
    size(); draw(performance.now());
    return {
      anchors: ANCHORS,
      destroy: function () {
        cancelAnimationFrame(raf); window.removeEventListener("resize", redraw);
        var x = gl && gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext();
        glc.remove(); cv.remove();
      }
    };
  }
  window.ChrSky = { mount: mount };
})();
