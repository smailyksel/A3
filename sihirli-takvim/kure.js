/* Sihirli Takvim: sıvı cam küre.
   Tek bir WebGL gölgelendiricisi; mikrofon düğmesi, dinleme ekranı ve çalan
   hatırlatma aynı küreyi kullanır. Renkler ayın paletinden gelir. */
'use strict';

const KURE_KOSE = 'attribute vec2 p; varying vec2 v; void main(){ v = p * 1.4; gl_Position = vec4(p, 0., 1.); }';
const KURE_PIKSEL = `
precision highp float;
varying vec2 v;
uniform float t, guc;
uniform vec3 a, b, c;
float h(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
// Kürenin içinde akan ışık
vec3 ic(vec3 d){
  float s = t * .22;
  float x = n(d * 1.5 + vec3(s, -s * .7, s * .5));
  float y = n(d * 2.3 + vec3(-s, s * .6, 4. + s) + x * 1.8);
  vec3 r = mix(a, b, smoothstep(.25, .75, x));
  r = mix(r, c, smoothstep(.62, .98, y) * .55);
  return r * (.42 + 1.05 * smoothstep(.2, .85, y));
}
void main(){
  float ang = atan(v.y, v.x);
  vec3 yon = vec3(cos(ang), sin(ang), t * (.35 + guc * .9));
  float R = 1. + (n(yon * vec3(1.3, 1.3, 1.)) - .5) * (.05 + .2 * guc);
  float r = length(v) / R;
  float kenar = fwidthsiz;
  float mas = 1. - smoothstep(1. - kenar, 1. + kenar, r);
  vec3 hale = mix(a, c, .5 + .5 * sin(ang * 2. + t * .6));
  float hg = exp(-max(r - 1., 0.) * 8.) * (.3 + .5 * guc) * (1. - mas) * smoothstep(1.4, 1.1, length(v));
  if (mas <= 0.) { gl_FragColor = vec4(hale * hg, hg * .6); return; }
  float z = sqrt(max(1. - r * r, 0.));
  vec3 N = normalize(vec3(v / R, z + .02));
  N = normalize(N + .16 * (vec3(n(N * 2.2 + t * .3), n(N * 2.2 + 7. - t * .26), .5) - .5));
  float f = pow(1. - z, 2.6);
  vec3 kir = refract(vec3(0, 0, -1), N, 1. / 1.38);
  vec3 renk = ic(kir * 1.35 + vec3(v * .35, 0.));
  // İnce zar yanardönerliği yalnızca kenarda
  vec3 zar = .5 + .5 * cos(6.283 * (f * 1.25 + vec3(0., .33, .67) + .08 * sin(t * .4 + ang)));
  renk += mix(c, zar, .55) * f * .95;
  // Yumuşak ışık kutusu, keskin parıltı, alttaki toplanan ışık
  float isik = smoothstep(.16, .0, abs(length(N.xy - vec2(-.1, .1)) - .68)) * smoothstep(.1, .85, dot(normalize(N.xy + 1e-4), normalize(vec2(-.5, .86))));
  renk += isik * .62;
  renk += pow(max(dot(N, normalize(vec3(-.48, .62, .62))), 0.), 90.) * 1.25;
  renk += mix(b, vec3(1.), .4) * smoothstep(.35, 1., dot(N.xy, normalize(vec2(.45, -.9)))) * f * 1.1;
  renk *= 1. + guc * .25;
  float al = clamp(.62 + f * .5 + isik * .4, 0., 1.);
  gl_FragColor = vec4(min(renk, 1.) * al, al) * mas + vec4(hale * hg, hg * .6) * (1. - mas);
}`;

function kureOlustur(tuval) {
  const gl = tuval.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  const k = { guc: 0, hedef: 0, renkler: null, ciz() {}, basla() {}, dur() {} };
  if (!gl) { tuval.classList.add('kure-yedek'); return k; }
  let yer;
  function kur() {
    const pr = gl.createProgram();
    const ek = (tip, kod) => { const s = gl.createShader(tip); gl.shaderSource(s, kod); gl.compileShader(s); gl.attachShader(pr, s); return s; };
    ek(gl.VERTEX_SHADER, KURE_KOSE);
    const ps = ek(gl.FRAGMENT_SHADER, KURE_PIKSEL.replace('fwidthsiz', (3.2 / tuval.width).toFixed(5)));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) { console.error(gl.getShaderInfoLog(ps)); tuval.classList.add('kure-yedek'); }
      yer = null; return;
    }
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    yer = {}; for (const u of ['t', 'guc', 'a', 'b', 'c']) yer[u] = gl.getUniformLocation(pr, u);
  }
  kur();
  tuval.addEventListener('webglcontextlost', e => e.preventDefault());
  tuval.addEventListener('webglcontextrestored', kur);

  const az = matchMedia('(prefers-reduced-motion: reduce)');
  let kare = 0, son = 0, zaman = 20, simdiki = null;
  k.ciz = () => {
    if (!yer || !k.renkler) return;
    simdiki = simdiki ? simdiki.map((r, i) => r.map((x, j) => x + (k.renkler[i][j] - x) * .06)) : k.renkler.map(r => r.slice());
    gl.uniform1f(yer.t, zaman); gl.uniform1f(yer.guc, k.guc);
    'abc'.split('').forEach((u, i) => gl.uniform3fv(yer[u], simdiki[i]));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const dongu = an => {
    kare = requestAnimationFrame(dongu);
    const sakin = k.hedef < .05 && k.guc < .05;
    if (an - son < (sakin ? 40 : 15)) return; // boştayken pil için yavaş
    const ds = Math.min((an - son) / 1000, .1); son = an;
    zaman += ds * (az.matches ? .12 : 1);
    k.guc += (k.hedef * (az.matches ? .3 : 1) - k.guc) * Math.min(1, ds * 7);
    k.ciz();
  };
  k.basla = () => { if (!kare) kare = requestAnimationFrame(dongu); };
  k.dur = () => { cancelAnimationFrame(kare); kare = 0; };
  return k;
}
