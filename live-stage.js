'use strict';
/* The light behind the whole app: a WebGL room and the glowing XY membranes. The main page ("studio") gets a
   dimmer, slower room at half the frame rate; the live view gets the full show.
   It only reads the music. When frames get slow it lowers its own quality, so sound always comes first.
   Light changes are smooth swells, never full-screen flashes. */
window.SP_STAGE = (() => {
  // One pair of lights per bass pattern: main and second colour.
  const LIGHTS = [
    ['#22D3EE','#3B5BFF'], ['#9B6BFF','#FF3D9A'], ['#FF4FA3','#FF8A3D'], ['#FFB020','#FF4D3D'],
    ['#A6F04A','#18C7A0'], ['#1FE0B0','#2A7BFF'], ['#FF5563','#7A2BFF'], ['#CFE6FF','#5A7DFF']
  ];
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const RGB = LIGHTS.map(p => p.map(rgb));
  const css = (c, a) => `rgba(${c.map(v => Math.round(v * 255)).join()},${a})`;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const SCALE = [0.8, 0.5, 0.3]; // canvas pixels per CSS pixel; the tier after the last one is "off"

  const canvas = document.createElement('canvas'); canvas.className = 'live-stage'; canvas.setAttribute('aria-hidden', 'true');
  const FRAG = `precision highp float;
uniform vec2 r; uniform float t, bt, lo, hi, kick, ten, air, brk, shock, dim; uniform vec3 a, b, p0, p1, p2, c0, c1, c2;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
vec3 lamp(vec2 u, vec3 p, vec3 c){ vec2 d = u - p.xy; return c * p.z * .05 / (dot(d, d) + .05); }
void main(){
  vec2 u = (gl_FragCoord.xy - .5 * r) / r.y;
  float haze = .55 + .45 * noise(u * 2.6 + vec2(t * .07, -t * .04)) + .35 * noise(u * 6. - t * .06);
  vec3 col = vec3(.016, .012, .05);
  float side = smoothstep(-.9, .9, u.x);
  vec3 wall = mix(a, b, side);
  // Floor and ceiling run towards the viewer with the beat.
  float y = u.y - .03, depth = .32 / (abs(y) + .012);
  vec2 g = vec2(u.x * depth, depth + bt * .5);
  vec2 q = abs(fract(g * vec2(1.4, 1.) + vec2(.5, 0.)) - .5), w = vec2(.012, .02) * (1. + depth * .55);
  float line = max(smoothstep(.5 - w.x, .5, q.x), smoothstep(.5 - w.y, .5, q.y));
  float far = exp(-depth * .2) * smoothstep(.0, .12, abs(y));
  col += wall * line * far * (y < 0. ? .75 + 1.1 * kick : .22) * (1. - .5 * brk);
  col += wall * .10 * exp(-abs(y) * 7.) * (1. + 1.6 * lo + 2. * ten);
  // Six moving heads. Tension pulls them all to the centre.
  for (int i = 0; i < 6; i++) {
    float f = float(i), s = (f - 2.5) / 2.5;
    vec2 o = vec2(s * .82, .62);
    float swing = sin(bt * .3927 + f * 1.7) * .55 - s * .25;
    float ang = mix(swing, atan(-o.x, .62), ten);
    vec2 dir = vec2(sin(ang), -cos(ang)), d = u - o;
    float along = dot(d, dir), off = abs(d.x * dir.y - d.y * dir.x);
    float wide = .012 + max(along, 0.) * mix(.10, .05, ten);
    float beam = step(0., along) * exp(-off * off / (wide * wide)) / (1. + along * 1.7);
    vec3 c = mix(mod(f, 2.) < .5 ? a : b, vec3(1., .93, .85), ten * .45);
    col += c * beam * haze * (.34 + .5 * hi + .35 * ten) * (1. - .55 * brk);
    col += c * .0016 / (dot(d, d) + .0012);
  }
  col += mix(b, a, haze) * air * .16 * haze;
  // The drop travels outwards as one ring.
  float ring = length(u) - shock * 1.5;
  col += mix(vec3(1.), a, .5) * exp(-ring * ring * 60.) * max(0., 1. - shock) * .8;
  col = col * dim + lamp(u, p0, c0) + lamp(u, p1, c1) + lamp(u, p2, c2);
  col = 1. - exp(-col * 1.35);
  col += (hash(gl_FragCoord.xy + fract(t)) - .5) / 160.;
  gl_FragColor = vec4(col, 1.);
}`;
  let gl = null, loc = null;
  function setup() {
    gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, stencil: false});
    if (!gl) return false;
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('stage', gl.getProgramInfoLog(program)); gl = null; return false; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    loc = {}; for (const u of ['r','t','bt','lo','hi','kick','ten','air','brk','shock','dim','a','b','p0','p1','p2','c0','c1','c2']) loc[u] = gl.getUniformLocation(program, u);
    return true;
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; canvas.hidden = true; });

  /* ---- what the music is doing ---- */
  const m = {bt: 0, lo: 0, hi: 0, kick: 0, ten: 0, air: 0, brk: 0, shock: 2, a: RGB[0][0].slice(), b: RGB[0][1].slice()};
  let bins = null;
  const ease = (from, to, dt, speed) => from + (to - from) * (1 - Math.exp(-dt * speed));
  function listen(dt) {
    let lo = 0, hi = 0;
    if (S.analyser) {
      if (!bins) bins = new Uint8Array(S.analyser.frequencyBinCount);
      S.analyser.getByteFrequencyData(bins);
      for (let i = 0; i < 3; i++) lo += bins[i] / 765;
      for (let i = 20; i < 70; i++) hi += bins[i] / 12750;
    }
    m.lo = ease(m.lo, lo, dt, 10); m.hi = ease(m.hi, hi, dt, 10);
    m.bt += dt * (calm.matches ? 0.15 : S.playing ? S.bpm / 60 * (1 + 2 * m.ten) : 0.35);
    m.kick *= Math.exp(-dt * 5);
    m.ten = ease(m.ten, SP_LIVE_FX.tension, dt, 6); m.air = ease(m.air, SP_LIVE_FX.air, dt, 4);
    m.brk = ease(m.brk, S.brk ? 1 : 0, dt, 3); m.shock = Math.min(2, m.shock + dt / 1.1);
    const light = RGB[S.bass.pat];
    for (let i = 0; i < 3; i++) { m.a[i] = ease(m.a[i], light[0][i], dt, 3); m.b[i] = ease(m.b[i], light[1][i], dt, 3); }
  }
  // Called by the main loop when a sixteenth is heard.
  function step(s) {
    if (running && !S.brk && S.slots[0] && !S.slots[0].mute && S.patterns[S.pat].steps[0][s]) m.kick = 1;
    for (const f of onStep) f(s);
  }
  const onStep = [];
  function drop() { if (running && !calm.matches) { m.shock = 0; shown().forEach(p => ripple(p, 1.6)); } }

  /* ---- XY membranes: a grid that bends towards the finger ---- */
  const HOT = [1, 0.42, 0.24], pads = [];
  const COLOR = {main: () => m.a, mix: () => m.b, bass: () => m.a, peak: () => HOT.map((v, i) => v + ([1, 0.86, 0.62][i] - v) * m.ten)};
  function addPad(box, kind, get, mode = 'live') {
    const cv = document.createElement('canvas'); cv.className = 'live-membrane'; cv.setAttribute('aria-hidden', 'true'); box.prepend(cv);
    const p = {mode, box, cv, c: cv.getContext('2d'), kind, get, held: false, e: 0, x: 0.5, y: 0, w: 0, h: 0, trail: [], ripples: [], sparks: [], rect: null};
    pads.push(p);
    return {hold: on => { p.held = on; if (on) ripple(p, 1); else ripple(p, 0.7); }};
  }
  function ripple(p, amp) { if (!calm.matches) { p.ripples.push({x: p.x, y: p.y, age: 0, amp}); if (p.ripples.length > 4) p.ripples.shift(); } }
  const shown = () => pads.filter(p => p.mode === mode);
  function measure() {
    for (const p of shown()) {
      const r = p.rect = p.box.getBoundingClientRect(), k = Math.min(1.5, devicePixelRatio || 1);
      const w = Math.round(r.width), h = Math.round(r.height);
      if (w !== p.w || h !== p.h || p.k !== k) { p.w = w; p.h = h; p.k = k; p.cv.width = w * k; p.cv.height = h * k; }
    }
  }
  const PX = new Float32Array(2000), PY = new Float32Array(2000), PG = new Float32Array(2000);
  function drawPad(p, now, dt) {
    const {c, w, h} = p; if (!w || !h) return;
    const [tx, ty] = p.get(), col = COLOR[p.kind](), still = calm.matches;
    p.x = ease(p.x, tx, dt, 26); p.y = ease(p.y, ty, dt, 26);
    p.e = ease(p.e, p.held ? 1 : 0.22, dt, p.held ? 14 : 4);
    const fx = p.x * w, fy = (1 - p.y) * h, R = Math.min(w, h) * 0.62, e = p.e, glow = e + m.kick * 0.25;
    c.setTransform(p.k, 0, 0, p.k, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const light = c.createRadialGradient(fx, fy, 0, fx, fy, R * 1.7);
    light.addColorStop(0, css(col, 0.42 * glow + 0.06)); light.addColorStop(0.35, css(col, 0.14 * glow + 0.03)); light.addColorStop(1, css(col, 0));
    c.fillStyle = light; c.fillRect(0, 0, w, h);

    // Bent grid. The finger itself never moves, so the picture stays true to the value.
    const cell = Math.max(18, Math.min(w, h) / 9), nx = Math.min(48, Math.ceil(w / cell)), ny = Math.min(36, Math.ceil(h / cell));
    const wob = p.kind === 'bass' ? S.bass.wob : 0, wobAt = m.bt * Math.PI * 2 * SP_BASS.WOBBLE[S.bass.wobRate][1];
    for (const r of p.ripples) r.age += dt;
    p.ripples = p.ripples.filter(r => r.age < 1.1);
    for (let j = 0, n = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, n++) {
      let x = i / nx * w, y = j / ny * h;
      const dx = fx - x, dy = fy - y, d2 = dx * dx + dy * dy, near = Math.exp(-d2 / (R * R * 0.5));
      const pull = near * (0.42 * e + 0.1 * m.kick);
      let ox = dx * pull, oy = dy * pull, lit = near;
      for (const r of p.ripples) {
        const rx = x - r.x * w, ry = y - (1 - r.y) * h, d = Math.hypot(rx, ry) || 1, q = (d - r.age * w * 0.9) / 34;
        const a = Math.exp(-q * q) * (1 - r.age / 1.1) * r.amp;
        ox += rx / d * a * 15; oy += ry / d * a * 15; lit += a * 0.7;
      }
      if (wob && !still) oy += Math.sin(i * 0.55 + wobAt) * wob * 9;
      if (p.kind === 'peak' && !still) oy += Math.sin(i * 0.9 + j + now * 9) * m.ten * 4;
      PX[n] = x + ox; PY[n] = y + oy; PG[n] = lit;
    }
    const LEVELS = 5, paths = Array.from({length: LEVELS}, () => new Path2D());
    const seg = (n1, n2) => { const l = Math.min(LEVELS - 1, (PG[n1] + PG[n2]) / 2 * LEVELS | 0); paths[l].moveTo(PX[n1], PY[n1]); paths[l].lineTo(PX[n2], PY[n2]); };
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const n = j * (nx + 1) + i; if (i < nx) seg(n, n + 1); if (j < ny) seg(n, n + nx + 1); }
    paths.forEach((path, l) => { c.strokeStyle = css(col, 0.24 + l * (0.09 + 0.09 * e)); c.lineWidth = 0.8 + l * 0.28; c.stroke(path); });

    // Light rays on both axes; the mix pad also marks its neutral line.
    if (p.kind === 'mix') { c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(w / 2 - 0.5, 0, 1, h); }
    for (const [x0, y0, x1, y1] of [[fx - R * 1.6, fy, fx + R * 1.6, fy], [fx, fy - R * 1.6, fx, fy + R * 1.6]]) {
      const ray = c.createLinearGradient(x0, y0, x1, y1);
      ray.addColorStop(0, css(col, 0)); ray.addColorStop(0.5, `rgba(255,255,255,${0.2 + 0.6 * e})`); ray.addColorStop(1, css(col, 0));
      c.strokeStyle = ray; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    }

    // Trail: echo makes it longer.
    if (!still) {
      const life = p.kind === 'mix' ? 0.35 + 1.3 * p.y : 0.4;
      if (p.held) p.trail.push({x: fx, y: fy, at: now});
      while (p.trail.length && (now - p.trail[0].at > life || p.trail.length > 90)) p.trail.shift();
      c.lineCap = 'round';
      for (let i = 1; i < p.trail.length; i++) {
        const a = p.trail[i - 1], b = p.trail[i], f = Math.max(0, 1 - (now - b.at) / life);
        c.strokeStyle = css(col, 0.55 * f); c.lineWidth = 1 + 13 * f; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      }
      if (p.held && p.sparks.length < 36 && tier < 2) for (let i = 0; i < 2; i++) {
        const a = Math.random() * 6.283, v = 30 + Math.random() * 110;
        p.sparks.push({x: fx, y: fy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (p.kind === 'peak' ? 90 * m.ten : 0), life: 1});
      }
      c.fillStyle = css(col.map(v => 0.5 + v / 2), 0.9);
      for (const s of p.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * 1.5; if (s.life > 0) c.fillRect(s.x, s.y, 2.6 * s.life, 2.6 * s.life); }
      p.sparks = p.sparks.filter(s => s.life > 0);
    }

    // The orb.
    const rad = 13 + 7 * e + 5 * m.kick, orb = c.createRadialGradient(fx - rad * 0.3, fy - rad * 0.35, 0, fx, fy, rad);
    orb.addColorStop(0, '#fff'); orb.addColorStop(0.3, css(col.map(v => 0.45 + v * 0.55), 1)); orb.addColorStop(0.8, css(col, 0.75)); orb.addColorStop(1, css(col, 0));
    c.fillStyle = orb; c.beginPath(); c.arc(fx, fy, rad, 0, 6.3); c.fill();
    c.strokeStyle = css(col, 0.35 + 0.5 * e); c.lineWidth = 1.5; c.beginPath(); c.arc(fx, fy, rad + 7 + 6 * m.kick, 0, 6.3); c.stroke();
  }

  /* ---- loop and quality ---- */
  let mode = 'studio';
  // Drum pads throw their own colour into the room for a moment.
  const hits = [{e: 0}, {e: 0}]; let turn = 0;
  function hit(el, color) {
    if (!running || mode !== 'studio' || !el.offsetParent) return;
    const r = el.getBoundingClientRect(), h = hits[turn = 1 - turn];
    h.e = 1; h.c = rgb(color); h.x = (r.left + r.width / 2 - innerWidth / 2) / innerHeight; h.y = (innerHeight / 2 - r.top - r.height / 2) / innerHeight;
  }
  // The canvas lives behind the page that is open.
  function setMode(next, host) { mode = next; host.prepend(canvas); if (running) { setTier(tier); measure(); } }

  let running = false, raf = 0, last = 0, drawn = 0, tier = 0, frames = 0, spent = 0, odd = 0;
  function size() {
    const k = SCALE[Math.min(tier, SCALE.length - 1)];
    canvas.width = Math.max(1, Math.round(innerWidth * k)); canvas.height = Math.max(1, Math.round(innerHeight * k));
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  }
  function setTier(n) { tier = Math.min(SCALE.length, n); canvas.hidden = !gl || tier >= (mode === 'studio' ? 2 : SCALE.length); if (!canvas.hidden) size(); }
  function frame(ms) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const gap = ms - last; last = ms;
    if (gap < 400) { frames++; spent += gap; }
    if (frames >= 30) { if (spent / frames > 40 && tier < SCALE.length) setTier(tier + 1); frames = spent = 0; }
    if (S.ecoMode && tier < 2) setTier(2);
    const list = shown(), busy = list.some(p => p.held);
    odd++;
    if ((tier >= 2 || (mode === 'studio' && !busy)) && odd % 2) return; // half rate for the main page and for struggling devices
    const dt = Math.min(0.1, (ms - drawn) / 1000 || 0.016), now = ms / 1000; drawn = ms;
    listen(dt);
    if (odd % 12 < 2) measure();
    if (gl && !canvas.hidden) {
      const one = (k, v) => gl.uniform1f(loc[k], v);
      gl.uniform2f(loc.r, canvas.width, canvas.height); one('t', calm.matches ? 0 : now % 1000);
      for (const k of ['bt','lo','hi','kick','ten','air','brk','shock']) one(k, k === 'bt' ? m.bt % 512 : m[k]);
      gl.uniform3fv(loc.a, m.a); gl.uniform3fv(loc.b, m.b);
      one('dim', mode === 'studio' ? 0.85 : 1);
      for (let i = list.length; i < 3; i++) {
        const h = hits[i - 1]; h.e *= Math.exp(-dt * 6);
        gl.uniform3f(loc['p' + i], h.x || 0, h.y || 0, h.e > 0.01 ? 0.42 * h.e : 0); gl.uniform3fv(loc['c' + i], h.c || m.a);
      }
      list.forEach((p, i) => {
        const r = p.rect; if (!r) return;
        gl.uniform3f(loc['p' + i], (r.left + p.x * r.width - innerWidth / 2) / innerHeight, (innerHeight / 2 - r.top - (1 - p.y) * r.height) / innerHeight, 0.05 + 0.5 * Math.max(0, p.e - 0.22));
        gl.uniform3fv(loc['c' + i], COLOR[p.kind]());
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    for (const p of list) if (p.rect && p.rect.width && p.rect.bottom > 0 && p.rect.top < innerHeight) drawPad(p, now, dt);
  }
  let ready = false;
  function start() {
    if (running) return;
    if (!ready) { ready = true; try { setup(); } catch (e) { gl = null; } }
    running = true; last = performance.now(); frames = spent = 0;
    setTier(tier); measure(); raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }
  document.body.prepend(canvas);
  window.addEventListener('resize', () => { if (running) { setTier(tier); measure(); } });
  return {canvas, LIGHTS, addPad, step, hit, drop, start, stop, setMode, get mode() { return mode; }, onStep, get running() { return running; }, get tier() { return tier; }, get webgl() { return !!gl; }, get music() { return m; }};
})();
