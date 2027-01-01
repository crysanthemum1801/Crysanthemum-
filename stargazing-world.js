/* The Stargazing world. Environment only: volumetric nebula, layered stars, the binary.
   ChrSky.mount(parent) → handle {destroy()} or null when WebGL is unavailable. */
(function () {
  "use strict";
  // Reserved world-space regions for future comets and memory stars (unused for now)
  var ANCHORS = [
    { id: "north-west-shallows", p: [-9, 7, -14], r: 4 },
    { id: "eastern-dark", p: [11, 2, -12], r: 4 },
    { id: "southern-drift", p: [-4, -9, -10], r: 3.5 }
  ];
  var QUAD = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  var HEAD = "precision highp float;uniform float t,f;uniform vec2 res;uniform vec3 eye,A,B;uniform mat3 rot;" +
    "uniform sampler2D tex;" +
    "float n3(vec3 x){vec3 p=floor(x),w=fract(x);w=w*w*(3.-2.*w);vec2 uv=p.xy+vec2(37.,17.)*p.z+w.xy;" +
    "vec2 g=texture2D(tex,(uv+.5)/256.).yx;return mix(g.x,g.y,w.z);}" +
    "float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*n3(p);p=p*2.07+vec3(1.7,9.2,3.1);a*=.5;}return s;}";
  // Nebula: emission + absorption marched through a warped density field, lit by both stars
  var NEB = HEAD +
    "vec3 light(vec3 p,vec3 s,vec3 c){vec3 d=p-s;return c*5./(2.+dot(d,d));}" +
    "void main(){vec2 q=(gl_FragCoord.xy-.5*res)/res.y;vec3 d=rot*normalize(vec3(q,-f));" +
    "vec3 col=vec3(.006,.008,.018)+vec3(.006,.005,.008)*n3(d*3.);float T=1.;" +
    "float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5);float s=5.+j*.4;" +
    "for(int i=0;i<STEPS;i++){vec3 p=eye+d*s;float dt=34./float(STEPS);" +
    "vec3 w=p*.16+vec3(t*.004,-t*.0025,t*.003);float k=n3(w*1.3+vec3(0.,0.,t*.006));" +
    "float n=fbm(w+1.6*vec3(k,n3(w.zxy*1.4),k*.7));" +
    // a tilted lane of cloud, hollowed around the binary so the pair stays legible
    "float lane=exp(-pow((p.y-p.x*.55+1.5*sin(p.x*.17))*.17,2.));float hole=smoothstep(2.5,8.,length(p));" +
    "float den=smoothstep(.46,.78,n)*(.2+lane)*hole;" +
    "float dust=smoothstep(.52,.72,fbm(w*2.3+7.))*lane*hole;" +
    "vec3 base=mix(vec3(.018,.055,.075),vec3(.085,.045,.04),smoothstep(-8.,10.,p.x+6.*(k-.5)));" +
    "vec3 e=base*(.7+2.*smoothstep(.62,.85,n))+(light(p,A,vec3(1.,.72,.38))+light(p,B,vec3(.38,.58,1.)))*.55;" +
    "col+=T*e*den*dt*.85;T*=exp(-(den*.09+dust*.5)*dt);s+=dt;if(T<.04)break;}" +
    // one distant spiral galaxy
    "vec2 g=(d.xy/max(-d.z,.1)-vec2(-.2,.34));g=mat2(.86,-.5,.5,.86)*g;g.y*=2.6;float r=length(g)*13.;" +
    "float arm=.55+.45*cos(atan(g.y,g.x)*2.-r*4.+t*.01);col+=T*vec3(.5,.45,.42)*(exp(-r*r*5.)+.22*arm*exp(-r*1.5))*(.6+.6*n3(vec3(g*70.,1.)));" +
    "gl_FragColor=vec4(col,1.);}";
  // Composite: tone map the nebula, then add the two stars as shaded, living bodies
  var COMP = HEAD + "uniform sampler2D neb;uniform vec2 nsize;uniform vec3 SA,SB;uniform vec2 rad;" +
    "vec3 star(vec3 s,float R,vec3 hot,vec3 rim,float seed){vec2 q=(gl_FragCoord.xy-s.xy)/R;float r=length(q);" +
    "float a=atan(q.y,q.x);vec3 c=vec3(0.);" +
    "if(r<1.){float z=sqrt(1.-r*r);vec3 n=vec3(q,z);float u=t*.05+seed;n.xz=mat2(cos(u),-sin(u),sin(u),cos(u))*n.xz;" +
    "float gr=fbm(n*5.+vec3(0.,t*.07,seed));c=mix(rim,hot,smoothstep(.25,.75,gr)*.7+z*.45)*(.65+.55*z);}" +
    "float o=max(r-1.,0.);float fl=fbm(vec3(cos(a)*3.+seed,sin(a)*3.,o*2.-t*.16));" +
    "c+=rim*(exp(-o*5.)*(.35+.9*fl)+.16/(1.+o*o*1.6))*smoothstep(.92,1.12,r);return c;}" +
    "void main(){vec2 uv=gl_FragCoord.xy/res;vec2 o=1.3/nsize;vec3 c=(texture2D(neb,uv+o).rgb+texture2D(neb,uv-o).rgb+texture2D(neb,uv+vec2(o.x,-o.y)).rgb+texture2D(neb,uv+vec2(-o.x,o.y)).rgb)*.25;" +
    "c+=star(SA,rad.x,vec3(1.,.95,.82),vec3(.93,.66,.3),2.)+star(SB,rad.y,vec3(.9,.95,1.),vec3(.4,.58,1.),11.);" +
    "c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c*=1.-.35*dot(uv-.5,uv-.5)*2.;" +
    "c+=(fract(sin(dot(gl_FragCoord.xy,vec2(41.3,289.1)))*45758.5)-.5)/255.;gl_FragColor=vec4(c,1.);}";
  var PV = "attribute vec4 p;attribute vec3 c;uniform float t,f,px;uniform vec2 res;uniform vec3 eye,A,B;uniform mat3 rot;varying vec4 col;" +
    "void main(){vec3 w=p.xyz;float kind=step(p.w,0.),al=1.;vec3 tint=c;" +
    // p.w<0: near dust, drifting and lit by the binary; p.w>0: star of that size
    "if(kind>.5){w+=vec3(sin(t*.031+c.x*40.),cos(t*.023+c.y*50.),sin(t*.017+c.z*60.))*1.4;" +
    "float a=5./(2.+dot(w-A,w-A)),b=5./(2.+dot(w-B,w-B));tint=vec3(.1,.11,.14)+vec3(1.,.72,.38)*a+vec3(.38,.58,1.)*b;al=.6;}" +
    "else al=.75+.25*sin(t*(.3+fract(p.w*7.31)*1.4)+p.x*9.);" +
    "vec3 v=(w-eye)*rot;if(v.z>-.5){gl_Position=vec4(2.,2.,2.,1.);return;}" +
    "gl_Position=vec4(v.x*f/-v.z*2.*res.y/res.x,v.y*f/-v.z*2.,0.,1.);" +
    "gl_PointSize=px*(kind>.5?clamp(-p.w*18./-v.z,1.,9.):p.w);col=vec4(tint,al);}";
  var PF = "precision mediump float;varying vec4 col;void main(){float r=length(gl_PointCoord-.5)*2.;" +
    "gl_FragColor=vec4(col.rgb*col.a*smoothstep(1.,0.,r),1.);}";

  function mount(parent) {
    var cv = document.createElement("canvas");
    var gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) return null;
    var low = (navigator.deviceMemory || 8) <= 4 || Math.min(screen.width, screen.height) < 360;
    var STEPS = low ? 20 : 34, OCT = low ? 3 : 4, scale = low ? 0.35 : 0.55;
    var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function prog(vs, fs) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
        var h = gl.createShader(s[0]);
        gl.shaderSource(h, s[1]); gl.compileShader(h); gl.attachShader(p, h);
        if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) console.warn("[sky]", gl.getShaderInfoLog(h));
      });
      gl.linkProgram(p);
      return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
    }
    var def = "#define STEPS " + STEPS + "\n#define OCT " + OCT + "\n";
    var neb = prog(QUAD, def + NEB), comp = prog(QUAD, def + COMP), pts = prog(PV, PF);
    if (!neb || !comp || !pts) return null;

    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    function texture(w, h, data, wrap, unit) {
      var x = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); });
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      return x;
    }
    // noise lattice: green repeats red at the (37,17) offset used for 3D lookup
    var noise = new Uint8Array(256 * 256 * 4), i, x, y;
    for (i = 0; i < 65536; i++) noise[i * 4] = rnd() * 256;
    for (y = 0; y < 256; y++) for (x = 0; x < 256; x++)
      noise[(y * 256 + x) * 4 + 1] = noise[(((y - 17) & 255) * 256 + ((x - 37) & 255)) * 4];
    texture(256, 256, noise, gl.REPEAT, 0);
    var target = texture(1, 1, null, gl.CLAMP_TO_EDGE, 1), fbo = gl.createFramebuffer();

    var quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var nStar = low ? 3500 : 9000, nDust = low ? 250 : 700, data = new Float32Array((nStar + nDust) * 7);
    for (i = 0; i < nStar + nDust; i++) {
      var v;
      if (i < nStar) {
        var u = rnd() * 2 - 1, a = rnd() * 6.283, R = 35 + 70 * rnd(), s = Math.sqrt(1 - u * u);
        var P = [s * Math.cos(a) * R, u * R, s * Math.sin(a) * R];
        if (i % 3 === 0) P[1] = P[0] * 0.55 + (rnd() - rnd()) * 14;   // dense stellar lane
        var warm = rnd(), b = 0.45 + 0.55 * Math.pow(rnd(), 3);
        v = [P[0], P[1], P[2], 1.4 + 3.6 * Math.pow(rnd(), 7), b, b * (0.9 + 0.05 * warm), b * (1.12 - 0.35 * warm)];
      } else v = [(rnd() - 0.5) * 22, (rnd() - 0.5) * 22, (rnd() - 0.3) * 16, -(0.15 + rnd() * 0.35), rnd(), rnd(), rnd()];
      data.set(v, i * 7);
    }
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

    cv.setAttribute("aria-hidden", "true");
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 2.5s";
    parent.insertBefore(cv, parent.firstChild);

    var W = 0, H = 0, nw = 0, nh = 0, raf = 0, frames = 0, last = 0, slow = 0, dead = false;
    var dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.75);
    function size() {
      var w = Math.max(1, Math.round(parent.clientWidth * dpr)), h = Math.max(1, Math.round(parent.clientHeight * dpr));
      var a = Math.max(1, Math.round(w / dpr * scale)), b = Math.max(1, Math.round(h / dpr * scale));
      if (w === W && h === H && a === nw && b === nh) return false;
      W = cv.width = w; H = cv.height = h; nw = a; nh = b;
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, nw, nh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      return true;
    }
    function uni(p, o) {
      for (var k in o) {
        var l = gl.getUniformLocation(p, k), q = o[k];
        if (k === "tex" || k === "neb") gl.uniform1i(l, q);
        else if (k === "rot") gl.uniformMatrix3fv(l, false, q);
        else if (typeof q === "number") gl.uniform1f(l, q);
        else gl["uniform" + q.length + "fv"](l, q);
      }
    }
    function full(p) {
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      var a = gl.getAttribLocation(p, "a");
      gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(a);
    }
    var t0 = performance.now();
    function draw(now) {
      if (dead) return;
      if (!still) raf = requestAnimationFrame(draw);
      // adaptive: sustained slow frames shrink the nebula buffer
      if (last && now - last > 40) slow++; else if (slow) slow--;
      last = now;
      if (slow > 45 && scale > 0.25) { scale *= 0.8; slow = 0; }
      var resized = size(), t = still ? 20 : (now - t0) / 1000 + 20;
      // camera: a very slow breathing orbit; unequal periods so it never visibly repeats
      var yaw = still ? 0 : 0.09 * Math.sin(t * 0.031) + 0.03 * Math.sin(t * 0.013);
      var pit = still ? 0 : 0.04 * Math.sin(t * 0.023);
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
      var rot = [cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp];
      var D = 17, eye = [rot[6] * D, rot[7] * D, rot[8] * D];
      var f = Math.min(1.5, 2.4 * W / H);
      // binary: same phase, radii and period as the universe's pair
      var B0 = typeof BIN === "object" ? BIN : null;
      var th = B0 ? binaryTheta(Date.now()) : t * 0.12;
      var ra = B0 ? B0.bb.R : 1, rb = B0 ? B0.cf.R : 1.3, unit = 4.6 / (ra + rb);
      var pha = B0 ? B0.bb.ph : 0, phb = B0 ? B0.cf.ph : Math.PI;
      function orbit(R, a) { var x = Math.cos(a) * R * unit, z = Math.sin(a) * R * unit; return [x * 0.93 - z * 0.15, x * 0.37 + z * 0.38, z * 0.9]; }
      var A = orbit(ra, th + pha), B = orbit(rb, th + phb);
      function project(P) {
        var d = [P[0] - eye[0], P[1] - eye[1], P[2] - eye[2]];
        var vx = rot[0] * d[0] + rot[1] * d[1] + rot[2] * d[2], vy = rot[3] * d[0] + rot[4] * d[1] + rot[5] * d[2];
        var z = -(rot[6] * d[0] + rot[7] * d[1] + rot[8] * d[2]);
        return [W / 2 + vx * f / z * H, H / 2 + vy * f / z * H, f / z * H];
      }
      var SA = project(A), SB = project(B);
      var U = { t: t, f: f, eye: eye, A: A, B: B, rot: rot, tex: 0 };
      // the cloud moves slowly, so it is re-marched only every third frame
      if (resized || frames++ % 3 === 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, nw, nh);
        gl.useProgram(neb); uni(neb, U); uni(neb, { res: [nw, nh] }); full(neb);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      gl.useProgram(comp); uni(comp, U);
      uni(comp, { res: [W, H], neb: 1, nsize: [nw, nh], SA: SA, SB: SB, rad: [SA[2] * 0.62, SB[2] * 0.5] });
      full(comp);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(pts); uni(pts, U); uni(pts, { res: [W, H], px: dpr });
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      var ap = gl.getAttribLocation(pts, "p"), ac = gl.getAttribLocation(pts, "c");
      gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 4, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(ac); gl.vertexAttribPointer(ac, 3, gl.FLOAT, false, 28, 16);
      gl.drawArrays(gl.POINTS, 0, nStar + nDust);
      gl.disableVertexAttribArray(ap); gl.disableVertexAttribArray(ac); gl.disable(gl.BLEND);
      cv.style.opacity = "1";
    }
    function onResize() { if (still) draw(performance.now()); }
    function onLost(e) { e.preventDefault(); cancelAnimationFrame(raf); cv.style.display = "none"; }
    window.addEventListener("resize", onResize);
    cv.addEventListener("webglcontextlost", onLost);
    raf = requestAnimationFrame(draw);
    return {
      anchors: ANCHORS,
      destroy: function () {
        dead = true; cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        cv.removeEventListener("webglcontextlost", onLost);
        var e = gl.getExtension("WEBGL_lose_context"); if (e) e.loseContext();
        cv.remove();
      }
    };
  }
  window.ChrSky = { mount: mount };
})();
