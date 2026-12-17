import * as THREE from 'three';
import gsap from 'gsap';
import { createToppings, sampleHalf } from './toppings.js';
import { noise2, wobble, ramp, rng } from './noise.js';
import { baked, bakeOnFirstDraw, bakeSize, noiseTile, cellTile, NOISE_PERIOD } from './bake.js';

// La pizza 3D, hecha toda con código (sin modelos ni texturas para bajar): masa con borde inflado, una sola capa
// de arriba (masa, salsa y queso) para las dos mitades y toppings instanciados que caen. Las texturas se hornean
// en la placa de video al armarla (bake.js). La pone en escena stage.js.

export const R = 1.5; // radio de la pizza grande
const TOP_R = R - 0.19; // la capa de arriba se mete abajo del borde
const TEX_R = 1.4; // las texturas de arriba cubren x, z de −TEX_R a TEX_R
const BASE_Y = 0.061, SAUCE_T = 0.005, CHEESE_T = 0.016, CHEESE_BUMP = 0.016; // altos de la capa de arriba
const HALF_C = 0.6;
const BUMP = 1.8; // el relieve del queso en la luz, más marcado que en la forma // centro de cada mitad (z = ∓0,6): de ahí se derrite el queso

const lin = (h) => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
// el mismo borde irregular que la masa (noise.js: wobble), en GLSL
const WOBBLE = 'float wob(float th) { return 0.028 * sin(3.0 * th + 1.3) + 0.016 * sin(5.0 * th + 0.4) + 0.009 * sin(11.0 * th + 2.1); }';

// --- Masa

// Burbujas del borde: centros al azar con radio y alto; bump(a, b) da cuánto levanta el punto (0 fuera de todas)
// (wrap: largo de la vuelta; las burbujas van en baldes por arco y cada punto mira solo las de su balde y los vecinos)
function bubbles(n, seed, place, wrap) {
  const r = rng(seed), list = Array.from({ length: n }, () => place(r)), B = 48, size = wrap / B;
  const bins = Array.from({ length: B }, (_, i) => list.filter((q) => [-1, 0, 1].some((d) => Math.floor((((q.a / size + d) % B) + B) % B) === i)));
  return (a, b) => {
    let best = 0;
    for (const q of bins[Math.floor(a / size) % B]) {
      let da = a - q.a;
      if (wrap) da -= Math.round(da / wrap) * wrap;
      const d2 = (da * da + (b - q.b) ** 2) / (q.r * q.r);
      if (d2 < 1) best = Math.max(best, q.h * (1 - d2) ** 2);
    }
    return best;
  };
}
// en el borde: (arco, alto) sobre la corteza; suaves y anchas
const CRUST_BUMP = 0.022;
const crustBubbles = bubbles(60, 21, (r) => ({ a: r() * Math.PI * 2 * R, b: 0.1 + r() * 0.12, r: 0.05 + r() * 0.06, h: CRUST_BUMP * (0.4 + r() * 0.6) }), Math.PI * 2 * R);

// Masa: perfil (radio, alto) girado, con el borde deformado según el ángulo. Colores de horno por vértice (solo lo
// grande: tostado arriba, claro abajo, enharinada la base); el leopardeado chico va en la textura (crustTexture).
function doughGeometry() {
  const prof = [[0, 0], [R * 0.5, 0], [R - 0.08, 0], [R - 0.02, 0.03], [R + 0.006, 0.09], [R - 0.004, 0.155], [R - 0.045, 0.212], [R - 0.105, 0.232],
    [R - 0.165, 0.205], [R - 0.21, 0.14], [R - 0.248, 0.086], [R - 0.285, 0.064], [R * 0.6, 0.06], [R * 0.3, 0.06], [0, 0.06]];
  const curve = new THREE.CatmullRomCurve3(prof.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const pts = curve.getPoints(64), SEG = 256, n = pts.length;
  const g = new THREE.LatheGeometry(pts.map((v) => new THREE.Vector2(Math.max(0, v.x), v.y)), SEG);
  // v de la textura: largo del perfil, con la base y el centro (que casi no se ven) comprimidos
  const vs = [0];
  for (let j = 1; j < n; j++) vs.push(vs[j - 1] + pts[j].distanceTo(pts[j - 1]) * ((pts[j].x + pts[j - 1].x) / 2 > R - 0.34 ? 1 : 0.06));
  const len = vs[n - 1], crest = vs[pts.reduce((b, p, j) => (p.y > pts[b].y ? j : b), 0)];
  const pos = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(pos.count * 3);
  const flour = new THREE.Color('#e7cf9e'), low = new THREE.Color('#e0ac66'), golden = new THREE.Color('#cc8740'), toast = new THREE.Color('#a45d27');
  const deep = new THREE.Color('#874a1f'), inner = new THREE.Color('#d39a58'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    uv.setY(i, vs[i % n] / len);
    const r = Math.hypot(x, z), th = Math.atan2(-z, x), rim = Math.max(0, (r - (R - 0.3)) / 0.3);
    const k = 1 + wobble(th, 1) * Math.min(1, r / (R - 0.3)) ** 3;
    x *= k; z *= k;
    y += rim * (0.012 * Math.sin(3 * th + 0.7) + 0.008 * Math.sin(7 * th + 2.3) + 0.012 * (noise2(x * 4, z * 4) - 0.5));
    // ampollas: empujan para afuera y arriba, con la punta más tostada
    const bump = rim > 0.3 && y > 0.06 ? crustBubbles(((th + Math.PI * 2) % (Math.PI * 2)) * R, y) : 0;
    const out = 1 + (bump * 0.7) / Math.max(0.1, Math.hypot(x, z));
    x *= out; z *= out; y += bump * 0.6;
    pos.setXYZ(i, x, y, z);
    const vary = noise2(x * 2.2 + 5, z * 2.2) - 0.5, outer = r > R - 0.12; // de qué lado del borde: afuera o hacia el queso
    if (y < 0.025 && r < R - 0.05) c.copy(flour).lerp(low, 0.3 + vary * 0.4);
    else if (rim > 0) {
      const up = ramp(0.03, 0.23, y); // tostado arriba, claro abajo
      c.copy(outer ? low : inner).lerp(golden, ramp(0, 0.55, up)).lerp(toast, ramp(0.5, 1, up) * (0.7 + vary)).lerp(deep, Math.min(0.85, (bump / CRUST_BUMP) ** 1.5 * 0.8));
    } else c.copy(inner);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  // costura del giro: la primera y la última columna son los mismos puntos; con la normal promediada no se ve la línea
  const nor = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j < n; j++) {
    a.fromBufferAttribute(nor, j).add(b.fromBufferAttribute(nor, SEG * n + j)).normalize();
    nor.setXYZ(j, a.x, a.y, a.z);
    nor.setXYZ(SEG * n + j, a.x, a.y, a.z);
  }
  return { geometry: g, len, crest };
}

// Textura del borde (multiplica los colores de vértice): leopardeado chico y disperso, más denso arriba, con aureola
// tostada; tostado ancho suave y poro fino. u: vuelta; v: largo del perfil (crest: dónde está lo más alto).
const SPOT_CELLS = 192; // celdas de manchas en la vuelta (≈ 0,05 de ancho), múltiplo de 8: cierra sin costura
function crustTexture(len, crest) {
  const big = bakeSize() > 1024;
  return baked(big ? 4096 : 2048, big ? 512 : 256, /* glsl */ `
uniform float uLen, uCrest;
// coordenadas de ruido sobre el borde desenrollado, con k ciclos por unidad, que cierran justo en la vuelta
vec2 around(float k, float s) {
  float m = ${NOISE_PERIOD.toFixed(1)} * max(1.0, floor(k * 6.2831853 * ${R.toFixed(2)} / ${NOISE_PERIOD.toFixed(1)} + 0.5));
  return vec2(vUv.x * m, s * m / (6.2831853 * ${R.toFixed(2)}));
}
void main() {
  float th = vUv.x * 6.2831853, s = vUv.y * uLen, d = abs(s - uCrest);
  #define AT(k, o) (around(k, s) + vec2(0.0, o))
  float cellW = 6.2831853 * ${R.toFixed(2)} / ${SPOT_CELLS.toFixed(1)};
  vec2 q = vec2(vUv.x * ${SPOT_CELLS.toFixed(1)}, s / cellW);
  float warp = fbmWrap2(AT(26.0, 0.0)) - 0.5;
  vec2 c = cells(q, ${SPOT_CELLS.toFixed(1)});
  float dens = mix(0.5, 0.05, smoothstep(0.03, 0.2, d)) * smoothstep(0.3, 0.68, fbmWrap3(AT(2.2, 11.0))); // en grupos
  float fr = fract(c.y * 37.3), rad = 0.1 + 0.36 * fr * fr, dd = c.x + warp * 0.2;
  float on = step(c.y, dens);
  float core = on * smoothstep(rad, rad * 0.4, dd), halo = on * smoothstep(rad * 2.6, rad * 0.6, dd);
  vec2 c2 = cells(q * 3.0, ${(SPOT_CELLS * 3).toFixed(1)}); // pintitas
  float fleck = step(c2.y, dens * 0.25) * smoothstep(0.2, 0.05, c2.x + warp * 0.1);
  float broad = fbmWrap3(AT(3.2, 5.0));
  vec3 m = vec3(mix(1.0, 0.78, smoothstep(0.45, 0.78, broad) * (1.0 - smoothstep(0.05, 0.32, d))));
  m *= 1.0 + 0.08 * (fbmWrap2(AT(75.0, 3.0)) - 0.5);
  m = mix(m, m * vec3(0.72, 0.55, 0.42), max(halo * 0.7, fleck * 0.5));
  m = mix(m, vec3(0.15, 0.1, 0.07), max(core, fleck * 0.75));
  outColor = vec4(m, 1.0);
}`, { color: true, wrapS: THREE.RepeatWrapping, uniforms: { uLen: { value: len }, uCrest: { value: crest } } });
}

// --- Capa de arriba: una sola para las dos mitades (misma masa, mismo queso, misma altura). Cada mitad solo cambia
// cuánto queso, salsa y cuánto se derritió (uniforms uH0, uH1), y se funden en la línea del medio sin escalón.

// A: color del queso (rgb) y su alto (a). B: hasta dónde llega el queso (r), variación de salsa y masa (g),
// grasa (b) y la línea del medio irregular (a). Mismas funciones en las dos, así el queso y la grasa coinciden.
const TOP_COMMON = /* glsl */ `
${WOBBLE}
vec2 pz() { return (vUv * 2.0 - 1.0) * ${TEX_R.toFixed(2)}; }
float lumps(vec2 p) { return fbm4(vec3(p * 2.6, 1.7)); }
float bubble(vec2 p, out float id) {
  vec2 c = cells(p * 9.0 + (fbm2(vec3(p * 1.3, 2.0)) - 0.5) * 3.0, 8.0);
  id = c.y;
  float warp = fbm2(vec3(p * 22.0, 4.0)) - 0.5;
  return step(c.y, 0.5) * smoothstep(0.2 + 0.3 * c.y, 0.0, c.x + warp * 0.2);
}`;
// A y B salen del mismo código (DATA elige cuál escribe; el compilador saca lo que no se usa). Dos shaders de una
// salida y no uno de dos: ANGLE (D3D) recompila el de dos salidas al dibujar y no se puede adelantar.
const TOP = `${TOP_COMMON}
void main() {
  vec2 p = pz();
  float r = length(p), th = atan(-p.y, p.x), lump = lumps(p), id, bub = bubble(p, id), g = fbm4(vec3(p * 3.5, 2.0));
  vec2 cs = cells(p * 30.0 + 3.1 + (fbm2(vec3(p * 2.1, 6.0)) - 0.5) * 5.0, 8.0);
  float small = step(cs.y, 0.07) * smoothstep(0.3, 0.0, cs.x);
  float h = clamp(0.55 * lump + 0.5 * bub + 0.15 * small, 0.0, 1.0);
  vec3 col = mix(${lin('#f3d995')}, ${lin('#ebc674')}, g);
  float gratin = smoothstep(0.5, 0.74, fbm4(vec3(p * 2.4, 5.0)) + 0.2 * smoothstep(0.7, 1.25, r));
  col = mix(col, ${lin('#e0a550')}, gratin * 0.75);
  col = mix(col, ${lin('#cf9246')}, smoothstep(0.8, 1.0, gratin) * 0.45);
  float toast = max(bub * smoothstep(0.25, 1.0, bub), small * 0.4);
  col = mix(col, ${lin('#c07a34')}, toast * mix(0.6, 0.9, gratin));
  col = mix(col, ${lin('#7c3f18')}, bub * step(id, 0.1) * smoothstep(0.5, 1.0, bub) * 0.85);
  col = mix(col, ${lin('#efc272')}, smoothstep(0.4, 0.2, lump) * (1.0 - bub) * 0.3); // grasa en lo bajo
#ifndef DATA
  outColor = vec4(pow(col, vec3(1.0 / 2.2)), h); // color en sRGB: sin escalones en 8 bits
#else
  float notch = fbm3(vec3(cos(th), sin(th), 0.0) * 4.5 + vec3(0.0, 0.0, 8.0));
  float edge = (1.255 + 0.03 * (notch - 0.5) - 0.075 * smoothstep(0.58, 0.72, notch)) * (1.0 + wob(th));
  float cover = smoothstep(edge + 0.012, edge - 0.012, r); // asoma la salsa en algunas muescas del borde
  float grease = clamp(smoothstep(0.5, 0.25, lump) * 0.75 + 0.3 * (fbm2(vec3(p * 9.0, 6.0)) - 0.3) - bub * 0.5, 0.0, 1.0);
  outColor = vec4(cover, g, grease, lump);
#endif
}`;

// Alto de la capa en (x, z) para la mitad con uH (queso, salsa, derretido, —); TOPTEX: texture o textureLod
const TOP_GLSL = /* glsl */ `
uniform sampler2D tA, tB;
uniform vec4 uH0, uH1;
float melt(vec2 xz, vec4 H, float side, float cover) {
  return H.x * cover * smoothstep(0.0, 0.25, H.z * 1.9 - distance(xz, vec2(0.0, side * ${HALF_C.toFixed(2)})));
}
float pile(vec2 xz, vec4 H, float side) {
  return H.x * (1.0 - H.z) * smoothstep(0.9, 0.0, distance(xz, vec2(0.0, side * ${HALF_C.toFixed(2)})));
}
float topH(vec2 xz, out vec4 a, out vec4 b, out float f, out float sauce) {
  vec2 uv = xz / ${(2 * TEX_R).toFixed(2)} + 0.5;
  a = TOPTEX(tA, uv);
  b = TOPTEX(tB, uv);
  float w = smoothstep(-0.12, 0.12, xz.y + (b.a - 0.5) * 0.14); // 0: mitad 0 (z < 0), 1: mitad 1
  f = mix(melt(xz, uH0, -1.0, b.r), melt(xz, uH1, 1.0, b.r), w);
  sauce = mix(uH0.y, uH1.y, w);
  return sauce * ${SAUCE_T} + f * (${CHEESE_T} + ${CHEESE_BUMP} * a.a) + mix(pile(xz, uH0, -1.0), pile(xz, uH1, 1.0), w) * 0.12;
}`;

function topLayer(phys, textures, prepare) {
  const H = [new THREE.Vector4(), new THREE.Vector4()];
  const m = phys({ roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.3 });
  const dither = m.onBeforeCompile, texel = (2 * TEX_R) / textures.size;
  m.onBeforeCompile = (s, r) => {
    dither(s, r);
    prepare(r); // las texturas compilan en paralelo con este material
    Object.assign(s.uniforms, { tA: { value: textures.jobs[0].texture }, tB: { value: textures.jobs[1].texture }, uH0: { value: H[0] }, uH1: { value: H[1] } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n#define TOPTEX(t, uv) textureLod(t, uv, 0.0)\n${TOP_GLSL}\nvarying vec2 vXZ;\nvarying vec3 vAxX, vAxY, vAxZ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec4 a, b; float f, sc; transformed.y += topH(position.xz, a, b, f, sc); }
  vXZ = position.xz;
  vAxX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0)); vAxY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0)); vAxZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n#define TOPTEX(t, uv) texture(t, uv)\n${TOP_GLSL}\nvarying vec2 vXZ;\nvarying vec3 vAxX, vAxY, vAxZ;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec4 ta, tb, t2; float f, sauce, f2, s2;
  float h0 = topH(vXZ, ta, tb, f, sauce);
  vec2 grad = ${BUMP.toFixed(1)} * vec2(topH(vXZ + vec2(${(texel * 1.5).toFixed(5)}, 0.0), t2, t2, f2, s2) - h0, topH(vXZ + vec2(0.0, ${(texel * 1.5).toFixed(5)}), t2, t2, f2, s2) - h0) / ${(texel * 1.5).toFixed(5)};
  float cheese = smoothstep(0.0, 0.5, f);
  vec3 dough = mix(${lin('#e8c587')}, ${lin('#cf964f')}, smoothstep(0.35, 0.75, tb.g)) * mix(1.0, 0.75, smoothstep(0.62, 0.8, ta.a) * (1.0 - sauce));
  vec3 base = mix(dough, mix(${lin('#9c2414')}, ${lin('#b53a1d')}, tb.g), sauce); // masa con aceite o salsa
  diffuseColor.rgb = mix(base, pow(ta.rgb, vec3(2.2)), cheese);
  float topRough = mix(mix(0.62, 0.42, sauce), mix(0.58, 0.3, tb.b), cheese);
  float topCoat = mix(0.18 + 0.12 * sauce, tb.b * 0.9, cheese); // brillo de grasa solo donde hay grasa`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = topRough;')
      .replace('#include <normal_fragment_maps>', `normal = normalize(vAxY - grad.x * vAxX - grad.y * vAxZ);`)
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\n  clearcoatNormal = normal;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  material.clearcoat *= topCoat;');
  };
  m.customProgramCacheKey = () => 'pizza-top';
  // grilla en anillos (más puntos al borde, donde está el queso que se corta) con el mismo borde irregular que la masa
  const g = new THREE.RingGeometry(0, TOP_R, 192, 52);
  g.rotateX(-Math.PI / 2);
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z), k = 1 + wobble(Math.atan2(-z, x), 1) * Math.min(1, r / (R - 0.3)) ** 3;
    pos.setXYZ(i, x * k, BASE_Y, z * k);
  }
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return { mesh, H };
}

// Las texturas de arriba y el alto de la capa donde cae cada topping (el medio del bulto del queso: con la masa
// apenas hundida no flotan)
function topTextures() {
  const size = bakeSize();
  return {
    size, jobs: [baked(size, size, TOP), baked(size, size, `#define DATA\n${TOP}`)],
    height: (cheese, sauce) => () => BASE_Y + (sauce ? SAUCE_T : 0) + (cheese ? CHEESE_T + CHEESE_BUMP * 0.45 : 0),
  };
}

// --- Vistas: entera, media o porción. Dos planos de recorte en coordenadas de la pizza (cortan masa, salsa, queso y
// toppings, también en la sombra); `shift` lleva el pedazo que queda al centro para que gire sobre sí mismo
const OFF = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100);
const wedge = (half) => {
  const d = new THREE.Vector3(0, 0, -1); // el pedazo apunta al fondo (θ = π/2, dentro de la mitad 0)
  return [Math.PI / 2 - half, Math.PI / 2 + half].map((th) => {
    const n = new THREE.Vector3(Math.sin(th), 0, Math.cos(th)); // perpendicular al borde (cos θ, 0, −sin θ)
    if (n.dot(d) < 0) n.negate();
    return new THREE.Plane(n, 0);
  });
};
const SLICE = Math.PI / 8;
const VIEW = {
  entera: { planes: [OFF, OFF], shift: 0, zoom: 1 },
  media: { planes: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), OFF], shift: (4 * R) / (3 * Math.PI), zoom: 1.15 },
  porcion: { planes: wedge(SLICE), shift: (2 * R * Math.sin(SLICE)) / (3 * SLICE), zoom: 1.6 },
};

/**
 * Arma la pizza de a pasos (cede el hilo entre geometrías pesadas). Orden: {a, b, size}, b = la otra mitad o null.
 * @param {{mat: (o: object) => THREE.Material, planes: THREE.Plane[], step: () => Promise<void>}} kit
 */
// Hilos de queso que cuelgan del corte (media y porción): bordes en coordenadas de la pizza, con hacia dónde sale el queso
const CUTS = {
  entera: [],
  media: [{ a: [-1.05, 0], b: [1.05, 0], out: [0, 1] }],
  porcion: [-1, 1].map((sg) => {
    const th = Math.PI / 2 + sg * SLICE, dx = Math.cos(th), dz = -Math.sin(th);
    return { a: [dx * 0.25, dz * 0.25], b: [dx * (R - 0.3), dz * (R - 0.3)], out: [sg * Math.sin(th) * -1, sg * Math.cos(th) * -1] };
  }),
};
const STRINGS = 5;

export async function build({ mat, phys, ao, planes, step }) {
  const group = new THREE.Group(), pie = new THREE.Group(); // group: entrada y salida (stage.js); pie: vista y tamaño
  group.add(pie);
  pie.add(ao(R * 2.3, R * 2.3));
  noiseTile(); // las baldosas de ruido (CPU), cada una en su paso
  await step();
  cellTile();
  await step();
  const crust = doughGeometry();
  await step();
  const crustMap = crustTexture(crust.len, crust.crest);
  const dough = new THREE.Mesh(crust.geometry, mat({ vertexColors: true, map: crustMap.texture, roughness: 0.88, side: THREE.DoubleSide }));
  dough.castShadow = dough.receiveShadow = true;
  pie.add(dough);
  await step();
  const textures = topTextures(), meshes = [dough];
  const top = topLayer(phys, textures, bakeOnFirstDraw(meshes, [crustMap, ...textures.jobs]));
  meshes.push(top.mesh); // también hornea si la capa de arriba se dibuja primero
  top.mesh.onBeforeRender = dough.onBeforeRender;
  pie.add(top.mesh);
  await step();
  const tops = createToppings(mat);
  tops.meshes.forEach((m) => pie.add(m));
  await step();
  const spots = [0, 1].map((h) => sampleHalf(h, R - 0.4, h * 7 + 3));

  // Hilos: tubos finitos que salen del borde del corte y bajan a la tabla; se mecen con el giro (resorte)
  const strMat = mat({ color: '#f3d595', roughness: 0.38, clippingPlanes: [] }), strings = new THREE.Group(), r = rng(5);
  const pull = Array.from({ length: STRINGS * 2 }, (_, i) => {
    const len = 0.05 + r() * 0.07, wob = (r() - 0.5) * 0.05;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.09, -0.02), new THREE.Vector3(wob * 0.3, 0.08, len * 0.5), new THREE.Vector3(wob, 0.04, len * 0.9), new THREE.Vector3(wob * 0.6, 0.008, len)]);
    const geo = new THREE.TubeGeometry(curve, 12, 0.013 + r() * 0.008, 6), pos = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let j = 0; j <= 12; j++) { // gruesa arriba, se estira en el medio y termina en gota
      const t = j / 12, f = 1.5 - 1.1 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 1.2 * ramp(0.82, 1, t);
      curve.getPointAt(t, c);
      for (let k = 0; k <= 6; k++) { const q = j * 7 + k; v.fromBufferAttribute(pos, q).sub(c).multiplyScalar(f).add(c); pos.setXYZ(q, v.x, v.y, v.z); }
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, strMat), pivot = new THREE.Group();
    m.castShadow = true;
    pivot.add(m);
    strings.add(pivot);
    return { pivot, t: (i % STRINGS + 0.2 + r() * 0.6) / STRINGS, a: 0, v: 0, k: 0.6 + r() * 0.8 };
  });
  strings.visible = false;
  pie.add(strings);
  const placeStrings = (cuts, on) => {
    strings.visible = on && cuts.length > 0;
    pull.forEach((s, i) => {
      const c = cuts[Math.floor(i / STRINGS)];
      s.pivot.visible = Boolean(c);
      if (!c) return;
      s.pivot.position.set(c.a[0] + (c.b[0] - c.a[0]) * s.t, 0, c.a[1] + (c.b[1] - c.a[1]) * s.t);
      s.base = Math.atan2(c.out[0], c.out[1]);
      s.pivot.rotation.y = s.base;
    });
  };
  const swing = (dt, vel) => {
    if (!strings.visible) return false;
    let moving = false;
    for (const s of pull) {
      s.v += (-vel * 9 * s.k - s.a) * 60 * dt; // se atrasan al girar y vuelven con un rebote
      s.v *= Math.exp(-7 * dt);
      s.a += s.v * dt;
      s.pivot.rotation.y = s.base + s.a;
      moving ||= Math.abs(s.v) > 1e-3 || Math.abs(s.a) > 1e-3;
    }
    return moving;
  };

  // --- Estado de cada mitad: el gusto que muestra y la animación en curso
  const halves = [0, 1].map(() => ({ pizza: null, items: [], mode: 'in', t: Infinity, tl: null }));
  let animating = 0, viewPlanes = VIEW.entera.planes, view = 'entera', viewTl = null;
  const has = (p, k) => Boolean(p?.toppings.includes(k));

  // uH: (queso, salsa, cuánto se derritió el queso, —) de cada mitad
  function showLayers(h, p) { top.H[h].set(has(p, 'muzzarella') ? 1 : 0, has(p, 'salsa') ? 1 : 0, 1, 0); }
  const surface = (p) => textures.height(has(p, 'muzzarella'), has(p, 'salsa'));
  // Una mitad cambia de gusto: los toppings viejos se levantan, el queso se derrite y los nuevos caen
  function setHalf(h, p, animate) {
    const s = halves[h];
    if (s.pizza === p) return;
    s.tl?.kill();
    const old = s.pizza;
    s.pizza = p;
    const place = () => {
      tops.clear(h);
      s.items = tops.place(h, p.toppings, spots[h], surface(p));
    };
    if (!animate) {
      place();
      showLayers(h, p);
      s.mode = 'in';
      s.t = Infinity;
      tops.update(s.items, 'in', Infinity);
      return;
    }
    animating++;
    const u = top.H[h], had = has(old, 'muzzarella'), gets = has(p, 'muzzarella');
    s.tl = gsap.timeline({ onComplete: () => { animating--; s.tl = null; }, onInterrupt: () => { animating--; } })
      .set(s, { mode: 'out', t: 1 })
      .to(s, { t: 0, duration: old ? 0.28 : 0.01, ease: 'power2.in' })
      .to(u, { y: has(p, 'salsa') ? 1 : 0, duration: 0.28, ease: 'power1.inOut' }, 0)
      .to(u, { z: had && !gets ? 0 : u.z, duration: 0.28, ease: 'power2.in' }, 0) // el queso que se va se junta al centro
      .add(() => {
        place();
        s.mode = 'in';
        s.t = 0;
        if (gets) u.set(1, u.y, had ? 0.55 : 0.12, 0); else u.x = 0; // un montón de queso que se derrite y se abre
      })
      .to(u, { z: 1, duration: 0.75, ease: 'power3.out' }, '>')
      .to(s, { t: tops.END, duration: tops.END, ease: 'none' }, '<0.1');
  }

  // Tamaño y vista: la pizza se achica, cambia el recorte y vuelve con rebote
  const pieTarget = (size) => {
    const v = VIEW[size.vista];
    return { s: size.escala * v.zoom, z: v.shift * size.escala * v.zoom };
  };
  function setView(size, animate) {
    const v = VIEW[size.vista], to = pieTarget(size);
    const apply = () => { viewPlanes = v.planes; view = size.vista; pie.position.z = to.z; placeStrings(CUTS[view], true); };
    viewTl?.kill();
    if (!animate) { apply(); pie.scale.setScalar(to.s); return; }
    if (size.vista === view) { viewTl = gsap.to(pie.scale, { x: to.s, y: to.s, z: to.s, duration: 0.6, ease: 'back.out(2)' }); return; }
    viewTl = gsap.timeline()
      .to(pie.scale, { x: 0.55 * pie.scale.x, y: 0.55 * pie.scale.y, z: 0.55 * pie.scale.z, duration: 0.2, ease: 'power2.in' })
      .add(apply)
      .fromTo(pie.scale, { x: to.s * 0.6, y: to.s * 0.6, z: to.s * 0.6 }, { x: to.s, y: to.s, z: to.s, duration: 0.65, ease: 'back.out(2.2)' });
  }

  return {
    group,
    set({ a, b, size }, animate) {
      setHalf(0, a, animate);
      setHalf(1, b ?? a, animate);
      setView(size, animate);
    },
    /** Avanza las animaciones del cuadro (vel: giro de la tabla en rad por cuadro); true si algo se movió. */
    tick(dt, vel = 0) {
      const sw = swing(dt, vel);
      if (!animating && !viewTl?.isActive()) return sw;
      halves.forEach((s) => tops.update(s.items, s.mode, s.t));
      return true;
    },
    // los planos de recorte siguen a la pizza en el mundo (gira con la tabla)
    beforeDraw() { viewPlanes.forEach((p, i) => planes[i].copy(p).applyMatrix4(pie.matrixWorld)); },
    // precalentado: cada topping en cada mitad, queso y salsa a la vista; después vuelve a como estaba
    warm(on) {
      placeStrings(on ? CUTS.porcion : CUTS[view], true);
      if (on) {
        [0, 1].forEach((h) => { tops.update(tops.place(h, tops.ALL, spots[h], textures.height(true, true)), 'in', Infinity); });
        return;
      }
      [0, 1].forEach((h) => {
        tops.clear(h);
        const s = halves[h];
        if (s.pizza) tops.update(s.items, 'in', Infinity);
      });
    },
  };
}
