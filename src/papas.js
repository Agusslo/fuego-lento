import * as THREE from 'three';
import gsap from 'gsap';
import config from './config.js';
import { createPieces } from './anim.js';
import { noise2, rng, ramp } from './noise.js';

// Papas fritas hechas con código: caja de cartón a rayas con el logo del local, llena de bastones de sección cuadrada
// que caen de a uno (más cuanto más grande el tamaño), sal que cae encima y, si llevan, una capa de cheddar fundido
// apoyada sobre las papas, con chorreadas que bajan entre ellas, y un potecito de cheddar al lado de la caja.

const BOX_H = 0.85, BOX_B = 0.4, BOX_T = 0.54; // alto y medio lado abajo y arriba
const RIM = 0.07; // borde blanco de arriba
const FILL_Y = 0.6; // cama de papas que tapa el fondo de la caja entre los bastones
const GRID = 7, MAX_FRIES = 48; // las papas van en una grilla sacudida: llenan la caja pareja, sin huecos
const COUNTS = [36, 42, 48]; // por tamaño, de chico a grande
const SCALES = [0.74, 0.82, 0.9]; // la caja es alta: así entra en el cuadro de la cámara
const FRY_L = 0.66, FRY_W = 0.034, SHAPES = 3; // largo y medio ancho de una papa; formas distintas de papa
const GRAINS = 120; // granos de sal
const HEAP = 0.9, INNER = 0.36; // las papas del medio (punta a menos de INNER del centro) no pasan de HEAP: el cheddar las tapa
const SAG = 0.05, DROOP = 0.07; // cuánto cae en los huecos y cuánto se vence el borde
const LAYER = 30, THICK = 0.04, DRIPS = 3, GROW = 0.45; // malla del cheddar, su grosor, chorreadas y cuánto tarda en volcarse
const RED = new THREE.Color('#c8321f'), WHITE = new THREE.Color('#f4ead8');

const halfW = (y) => BOX_B + ((BOX_T - BOX_B) * y) / BOX_H; // medio lado de la caja a la altura y

// Caja: un torno llevado a planta cuadrada (los cuatro lados rectos), abierto arriba.
// Rayas con color por cara (bordes nítidos), borde blanco y las esquinas un poco más oscuras (el pliegue).
function boxGeometry() {
  const prof = [[0, 0.002], [BOX_B, 0.002], [halfW(BOX_H - RIM), BOX_H - RIM], [BOX_T, BOX_H]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(prof, 64).toNonIndexed(), pos = g.attributes.position;
  const band = new Uint8Array(pos.count), along = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i), m = Math.max(Math.abs(x), Math.abs(z));
    if (m < 1e-6) continue;
    const front = Math.abs(z) >= Math.abs(x);
    along[i] = front ? x / Math.abs(z) : z / Math.abs(x);
    band[i] = y > BOX_H - RIM - 1e-4 ? 1 : 0;
    if (y < 0.01) { pos.setX(i, (x / m) * BOX_B); pos.setZ(i, (z / m) * BOX_B); continue; }
    const w = halfW(y);
    pos.setXYZ(i, (x / m) * w, y, (z / m) * w);
  }
  const col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let t = 0; t < pos.count; t += 3) {
    let a = 0, b = 0, low = 0;
    for (let v = t; v < t + 3; v++) { a += along[v]; b += band[v]; low += pos.getY(v) < 0.01 ? 1 : 0; }
    const base = b === 3 || low === 3 ? WHITE : Math.floor((a / 3 + 1) * 3.5) % 2 ? RED : WHITE;
    for (let v = t; v < t + 3; v++) col.set(c.copy(base).multiplyScalar(1 - 0.16 * Math.abs(along[v]) ** 8).toArray(), v * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Logo impreso en la cara de adelante: disco crema con borde rojo, una llamita y el nombre del local
function logoTexture() {
  const cv = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), x = cv.getContext('2d');
  x.fillStyle = '#f4ead8';
  x.beginPath(); x.arc(128, 128, 120, 0, Math.PI * 2); x.fill();
  x.lineWidth = 10; x.strokeStyle = '#c8321f';
  x.beginPath(); x.arc(128, 128, 110, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#e0731c';
  x.beginPath(); x.moveTo(128, 34); x.bezierCurveTo(168, 80, 150, 104, 128, 112); x.bezierCurveTo(106, 104, 92, 76, 128, 34); x.fill();
  x.fillStyle = '#7a1e12';
  x.textAlign = 'center';
  config.nombre.split(/\s+/).slice(0, 2).forEach((w, i) => {
    x.font = `italic 900 ${w.length > 6 ? 40 : 50}px Fraunces, Georgia, serif`;
    x.fillText(w, 128, 160 + i * 48, 200);
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Una papa: sección cuadrada con las aristas biseladas, un poco curva, el ancho que varía y las puntas irregulares.
// Color por vértice: dorada en el medio de cada cara, más tostada en las aristas y en las puntas, con manchas.
function fryGeometry(seed) {
  const r = rng(seed), S = 9, W = FRY_W, C = W * 0.3, bend = (r() - 0.5) * 0.09, wob = r() * 50;
  const sec = [[W, 0, 0], [W, W - C, 1], [W - C, W, 1], [0, W, 0], [-W + C, W, 1], [-W, W - C, 1], [-W, 0, 0], [-W, -W + C, 1], [-W + C, -W, 1], [0, -W, 0], [W - C, -W, 1], [W, -W + C, 1]];
  const N = sec.length, pos = [], col = [], c = new THREE.Color();
  const MID = new THREE.Color(1, 0.96, 0.88), EDGE = new THREE.Color(0.82, 0.62, 0.42), TIP = new THREE.Color(0.66, 0.44, 0.27);
  const ext = [r() * 0.03, r() * 0.03]; // cuánto sobresale cada punta
  for (let j = 0; j <= S; j++) {
    const t = j / S, y = (t - 0.5) * FRY_L, xo = bend * 4 * t * (1 - t), end = j === 0 || j === S;
    const wf = (1 + 0.1 * (noise2(t * 3 + wob, seed) - 0.5)) * (end ? 0.84 : 1), toast = ramp(0.14, 0, Math.min(t, 1 - t));
    for (const [sx, sz, edge] of sec) {
      const jx = end ? (r() - 0.5) * 0.3 * W : 0, jz = end ? (r() - 0.5) * 0.3 * W : 0;
      pos.push(sx * wf + xo + jx, y + (end ? (j ? ext[1] : -ext[0]) * (0.4 + r() * 0.6) : 0), sz * wf + jz);
      c.copy(edge ? EDGE : MID).multiplyScalar(0.9 + 0.16 * noise2(t * 7 + sx * 30, wob + sz * 30)).lerp(TIP, toast * 0.8);
      col.push(c.r, c.g, c.b);
    }
  }
  const caps = [];
  for (const [j, dy] of [[0, -1], [S, 1]]) {
    caps.push(pos.length / 3);
    pos.push(bend * 4 * (j / S) * (1 - j / S), dy * (FRY_L / 2 + ext[j ? 1 : 0] + 0.006), 0);
    col.push(TIP.r, TIP.g, TIP.b);
  }
  const side = [], cap = [[], []];
  for (let j = 0; j < S; j++) for (let k = 0; k < N; k++) {
    const a = j * N + k, b = j * N + ((k + 1) % N);
    side.push(a, b, a + N, b, b + N, a + N);
  }
  for (let k = 0; k < N; k++) {
    cap[0].push(caps[0], (k + 1) % N, k);
    cap[1].push(caps[1], S * N + k, S * N + ((k + 1) % N));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const make = (flip) => {
    const idx = [...side, ...cap[0], ...cap[1]];
    if (flip) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  };
  make(false);
  if (g.attributes.normal.getX(N) < 0) make(true); // la cara +x tiene que mirar para afuera
  return g;
}

// "Rayo" hacia abajo contra una papa (una cápsula de a, abajo, a b, arriba): lo más alto que toca la vertical por
// (x, z), o -Infinity si no la toca. Cuentas en vez de Raycaster: miles de rayos por tamaño sin trabar el celu.
const FRY_R = FRY_W * 1.2;
function fryTop({ a, b }, x, z) {
  const dx = b.x - a.x, dz = b.z - a.z, ox = a.x - x, oz = a.z - z;
  const A = dx * dx + dz * dz, B = dx * ox + dz * oz, C = ox * ox + oz * oz - FRY_R * FRY_R;
  let t = 1;
  if (A > 1e-9) {
    const disc = B * B - A * C;
    if (disc < 0) return -Infinity;
    const t0 = (-B - Math.sqrt(disc)) / A, t1 = (-B + Math.sqrt(disc)) / A;
    if (t1 < 0 || t0 > 1) return -Infinity;
    t = Math.min(1, t1);
  } else if (C > 0) return -Infinity;
  const px = ox + dx * t, pz = oz + dz * t;
  return a.y + (b.y - a.y) * t + Math.sqrt(Math.max(0, FRY_R * FRY_R - px * px - pz * pz));
}

// De frente a la luz del horno el #ffb020 se pasa de blanco y el tone mapping lo lava a salmón: el color de vértice
// lo baja y le saca azul, y queda amarillo cheddar
const CHEDDAR = new THREE.Color(0.62, 0.5, 0.12);
const solidColor = (g, [r, gr, b] = [1, 1, 1]) => g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [r, gr, b]).flat(), 3));

// Capa de cheddar: malla plana subdividida, cada vértice apoyado con un rayo hacia abajo sobre las papas. Queda encima
// de todas las que tapa (puente sobre las rendijas, nunca por debajo de una papa); las más altas están todas afuera de
// INNER y asoman alrededor del borde. Borde irregular y más fino que el medio. Los triángulos van del centro hacia
// afuera: drawRange la hace volcarse.
function cheeseLayer(heightAt, seed) {
  const N = LAYER + 1, E = halfW(BOX_H) - 0.06, r = rng(seed), xs = (i) => -E + (2 * E * i) / LAYER;
  const raw = Float32Array.from({ length: N * N }, (_, k) => heightAt(xs(k % N), xs(Math.floor(k / N))));
  const low = raw.map((v) => Math.min(v, HEAP + FRY_R + 0.02));
  const near = (src, fn) => src.map((_, k) => {
    const i = k % N, j = Math.floor(k / N), v = [];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (i + a >= 0 && i + a < N && j + b >= 0 && j + b < N) v.push(src[(j + b) * N + i + a]);
    return fn(v);
  });
  let h = low;
  for (let pass = 0; pass < 2; pass++) h = near(h, (v) => Math.max(...v)); // puente sobre las rendijas entre papas
  for (let pass = 0; pass < 2; pass++) h = near(h, (v) => v.reduce((x, y) => x + y) / v.length); // se marcan las papas de abajo
  h = h.map((v, k) => Math.max(v, low[k])); // el suavizado no la deja por debajo de ninguna papa
  // donde no hay papa justo abajo el puente se vence y la salsa cae en el hueco (suavizado: pozos, no pinchazos)
  const sag = near(h.map((v, k) => Math.min(SAG, (v - low[k]) * 0.7)), (v) => v.reduce((x, y) => x + y) / v.length);
  // borde: un círculo deformado con ruido, adentro de la boca de la caja
  const cx = (r() - 0.5) * 0.06, cz = (r() - 0.5) * 0.06, ph = r() * 50;
  const edge = (a) => Math.min(INNER, E * 0.66 * (1 + 0.36 * (noise2(Math.cos(a) * 1.4 + ph, Math.sin(a) * 1.4 + ph) - 0.5) + 0.05 * Math.sin(a * 7 + ph)));
  const fr = new Float32Array(N * N), keep = new Uint8Array(N * N), pos = new Float32Array(N * N * 3), col = new Float32Array(N * N * 3);
  for (let k = 0; k < N * N; k++) {
    const dx = xs(k % N) - cx, dz = xs(Math.floor(k / N)) - cz;
    fr[k] = Math.hypot(dx, dz) / edge(Math.atan2(dz, dx));
    if (fr[k] < 1) keep[k] = 2;
  }
  for (let k = 0; k < N * N; k++) if (!keep[k]) {
    const i = k % N, j = Math.floor(k / N);
    if ([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([a, b]) => keep[(j + b) * N + i + a] === 2 && i + a >= 0 && i + a < N)) keep[k] = 1;
  }
  // tono según el grosor: más claro donde es fino (borde), más oscuro donde se junta
  const c = new THREE.Color(), THIN = CHEDDAR.clone().multiply(new THREE.Color(1.35, 1.4, 1.7)), FAT = CHEDDAR.clone().multiply(new THREE.Color(0.85, 0.72, 0.55));
  for (let k = 0; k < N * N; k++) {
    let x = xs(k % N), z = xs(Math.floor(k / N));
    if (keep[k] === 1) { // el de afuera se corre hasta el borde: contorno parejo, sin escalones de la grilla
      const a = Math.atan2(z - cz, x - cx), R = edge(a);
      x = cx + Math.cos(a) * R; z = cz + Math.sin(a) * R; fr[k] = 1;
    }
    // borde fino y caído: en el último tramo se afina y se vence sobre lo que tenga abajo, como salsa (no feta)
    const rim = 1 - ramp(0, 0.45, 1 - fr[k]), thick = THICK * (1 - rim) ** 1.5 * (0.7 + 0.6 * noise2(x * 6 + seed, z * 6));
    const y = Math.max(low[k] + 0.003, h[k] - sag[k] - DROOP * rim * rim);
    pos.set([x, y + 0.004 + thick, z], k * 3);
    c.copy(THIN).lerp(FAT, thick / (THICK * 1.3));
    col.set([c.r, c.g, c.b], k * 3);
  }
  const tris = [];
  for (let j = 0; j < LAYER; j++) for (let i = 0; i < LAYER; i++) {
    const k00 = j * N + i, k10 = k00 + 1, k01 = k00 + N, k11 = k01 + 1;
    for (const t of [[k00, k01, k10], [k10, k01, k11]]) if (t.every((k) => keep[k])) tris.push(t);
  }
  tris.sort((p, q) => p.reduce((acc, k) => acc + fr[k], 0) - q.reduce((acc, k) => acc + fr[k], 0));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(tris.flat());
  g.computeVertexNormals();
  // chorreadas: desde el borde de la capa, donde abajo hay una rendija entre papas, bien adentro de la caja
  const gaps = [];
  for (let k = 0; k < N * N; k++) {
    const x = pos[k * 3], z = pos[k * 3 + 2];
    // del lado que mira la cámara (la caja está girada 0,5 rad): así se ven
    if (keep[k] && fr[k] > 0.8 && h[k] - raw[k] > 0.08 && Math.max(Math.abs(x), Math.abs(z)) < 0.36 && 0.88 * z - 0.48 * x > 0.05) gaps.push([x, pos[k * 3 + 1], z, raw[k]]);
  }
  const drips = [];
  while (drips.length < DRIPS && gaps.length) {
    const [x, y, z, floor] = gaps.splice(Math.floor(r() * gaps.length), 1)[0];
    if (drips.some((d) => Math.hypot(d[0].x - x, d[0].z - z) < 0.15)) continue;
    const len = Math.min(y - floor - 0.01, 0.1 + r() * 0.08), w = (r() - 0.5) * 0.02;
    drips.push([0, 0.33, 0.66, 1].map((t) => new THREE.Vector3(x + w * t * t, y + 0.01 - len * t, z - w * t)));
  }
  return { geo: g, count: tris.length * 3, drips };
}

// Chorreada: tubo que baja pegado entre las papas, más fino hacia la punta. Índices de arriba abajo: drawRange la estira.
const DRIP_S = 16, DRIP_R = 8;
function dripGeometry(pts) {
  const curve = new THREE.CatmullRomCurve3(pts), frames = curve.computeFrenetFrames(DRIP_S, false), pos = [], nor = [], idx = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i <= DRIP_S; i++) {
    const t = i / DRIP_S, rad = 0.034 * (1 - 0.75 * t ** 1.3) * (i === DRIP_S ? 0.15 : 1);
    curve.getPointAt(t, p);
    for (let k = 0; k <= DRIP_R; k++) {
      const a = (k / DRIP_R) * Math.PI * 2;
      n.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(p.x + n.x * rad, p.y + n.y * rad, p.z + n.z * rad);
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < DRIP_S; i++) for (let k = 0; k < DRIP_R; k++) {
    const a = i * (DRIP_R + 1) + k, b = a + DRIP_R + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return solidColor(g, CHEDDAR.toArray());
}

// Cama de papas: tapa el fondo de la caja entre los bastones (de cerca se ven papas apretadas, no el cartón)
function bedGeometry() {
  const w = halfW(FILL_Y) - 0.004, g = new THREE.PlaneGeometry(2 * w, 2 * w, 64, 64).rotateX(-Math.PI / 2), pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3), c = new THREE.Color(), DARK = new THREE.Color(0.25, 0.1, 0.02), LIGHT = new THREE.Color(0.75, 0.4, 0.06);
  for (let i = 0; i < pos.count; i++) {
    // papas acostadas en tandas: cada mancha de ruido con su dirección, bastones paralelos con rendijas oscuras
    const x = pos.getX(i), z = pos.getZ(i), th = Math.floor(noise2(x * 4, z * 4) * 4) * (Math.PI / 4);
    const v = Math.abs(Math.sin((x * Math.cos(th) + z * Math.sin(th)) * 58)) ** 0.5;
    pos.setY(i, FILL_Y + 0.03 * v);
    c.copy(DARK).lerp(LIGHT, v).multiplyScalar(0.6 + 0.25 * noise2(x * 8, z * 8)); // en sombra, entre las papas
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Potecito de cheddar: vaso de cartón blanco con el borde rojo, lleno de salsa con un poco de panza
const POT_R = 0.11, POT_H = 0.15;
function potGeometry() {
  const prof = [[0, 0.004], [POT_R * 0.84, 0.004], [POT_R * 0.995, POT_H - 0.022], [POT_R, POT_H - 0.02], [POT_R + 0.008, POT_H], [POT_R - 0.006, POT_H + 0.006], [POT_R * 0.82, 0.02], [0, 0.02]];
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 40), pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) col.set((i % prof.length >= 3 && i % prof.length <= 5 ? RED : WHITE).toArray(), i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function potSauceGeometry() {
  const top = POT_H - 0.02, wall = POT_R * 0.82 + (POT_R - 0.006 - POT_R * 0.82) * ((top - 0.02) / (POT_H - 0.014));
  const prof = [[wall, top - 0.008], [wall * 0.92, top], [wall * 0.6, top + 0.008], [0, top + 0.012]]; // de afuera adentro: la cara mira arriba
  return solidColor(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 40).rotateY(0.3), CHEDDAR.toArray());
}

export async function build({ mat, phys, ao, step }) {
  const group = new THREE.Group(), box = new THREE.Group();
  box.rotation.y = 0.5;
  group.add(box);
  box.add(ao(1.35, 1.35));

  const carton = new THREE.Mesh(boxGeometry(), mat({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }));
  const slope = Math.atan((BOX_T - BOX_B) / BOX_H), LOGO_Y = 0.36;
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), mat({ map: logoTexture(), alphaTest: 0.5, roughness: 0.7 }));
  logo.position.set(0, LOGO_Y, halfW(LOGO_Y) + 0.004);
  logo.rotation.x = slope; // igual que la pared: arriba más afuera
  carton.add(logo);
  carton.castShadow = carton.receiveShadow = true;
  const bed = new THREE.Mesh(bedGeometry(), mat({ vertexColors: true, roughness: 0.6 }));
  bed.receiveShadow = true;
  carton.add(bed);
  box.add(carton);
  carton.visible = false;
  await step();

  // Bastones: lugar, inclinación, largo y tono fijos; los primeros son los de la caja chica, así al agrandar solo caen los que faltan
  const fryMat = mat({ vertexColors: true, roughness: 0.5 });
  const shapes = Array.from({ length: SHAPES }, (_, s) => fryGeometry(11 + s * 7));
  const fries = shapes.map((geo) => {
    const m = new THREE.InstancedMesh(geo, fryMat, Math.ceil(MAX_FRIES / SHAPES));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    box.add(m);
    return m;
  });
  const r = rng(31), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color(), GOLD = new THREE.Color('#f3b847'), DEEP = new THREE.Color('#cf8327');
  const cells = Array.from({ length: GRID * GRID }, (_, k) => [((k % GRID) + 0.5) / GRID * 2 - 1, (Math.floor(k / GRID) + 0.5) / GRID * 2 - 1]);
  for (let k = cells.length - 1; k > 0; k--) { const m = Math.floor(r() * (k + 1)); [cells[k], cells[m]] = [cells[m], cells[k]]; }
  const UP = new THREE.Vector3(0, 1, 0);
  const fits = (e) => { const w = halfW(Math.min(e.y, BOX_H)) - FRY_W * 1.6; return Math.abs(e.x) < w && Math.abs(e.z) < w; };
  const FRIES = Array.from({ length: MAX_FRIES }, (_, i) => {
    const mesh = fries[i % SHAPES], slot = Math.floor(i / SHAPES), len = 0.78 + r() * 0.32;
    mesh.setMatrixAt(slot, ZERO);
    mesh.setColorAt(slot, c.copy(GOLD).lerp(DEEP, r() * 0.6));
    let f;
    for (let tries = 0; tries < 30; tries++) { // inclinada y a distinta altura, pero sin atravesar la caja
      const tilt = tries < 20 ? 0.9 : 0.25, x = cells[i][0] * 0.38 + (r() - 0.5) * 0.08, z = cells[i][1] * 0.38 + (r() - 0.5) * 0.08, y = 0.58 + r() * 0.3; // copete: sobresale del borde
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * tilt, r() * Math.PI, (r() - 0.5) * tilt));
      const ax = UP.clone().applyQuaternion(q).multiplyScalar((FRY_L * len) / 2), mid = new THREE.Vector3(x, y, z);
      const [lo, hi] = [mid.clone().sub(ax), mid.clone().add(ax)].sort((u, v) => u.y - v.y);
      f = { i, mesh, slot, len, x, y, z, q, a: lo, b: hi };
      if (fits(lo) && fits(hi)) break;
    }
    const over = f.b.y - HEAP + r() * 0.1; // las del medio quedan debajo del cheddar, a distintas alturas (se marcan abajo)
    if (Math.hypot(f.b.x, f.b.z) < INNER && over > 0) { f.y -= over; f.a.y -= over; f.b.y -= over; }
    return f;
  });
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const restOf = (f, out) => out.compose(p.set(f.x, f.y, f.z), f.q, sc.set(1, f.len, 1));
  const fry = (i, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      const f = FRIES[i];
      f.mesh.setMatrixAt(f.slot, m4.compose(p.set(f.x, f.y + lift, f.z), f.q, sc.set(sx * k, sy * k * f.len, sx * k)));
      f.mesh.instanceMatrix.needsUpdate = true;
    },
  });
  await step();

  // Sal: granitos sobre la cara de arriba de cada papa (la que más mira al cielo), en el lugar donde queda apoyada
  const salt = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat({ color: '#fffaf0', roughness: 0.35 }), GRAINS);
  salt.receiveShadow = true;
  salt.frustumCulled = false;
  salt.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  box.add(salt);
  const SIDES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
  const up = new THREE.Vector3(), grains = Array.from({ length: GRAINS }, (_, g) => {
    const f = FRIES[g % MAX_FRIES];
    const n = SIDES.reduce((best, s) => (up.copy(s).applyQuaternion(f.q).y > best.y ? { s, y: up.y } : best), { s: SIDES[0], y: -2 }).s;
    const local = new THREE.Vector3().addScaledVector(n, FRY_W * 1.05).addScaledVector(new THREE.Vector3(n.z, 0, -n.x), (r() - 0.5) * 1.6 * FRY_W);
    local.y = (r() - 0.5) * 0.7 * FRY_L;
    const at = local.applyMatrix4(restOf(f, new THREE.Matrix4())), s = 0.009 + r() * 0.007;
    salt.setMatrixAt(g, ZERO);
    return { fry: f.i, m: new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), new THREE.Vector3(s, s, s)) };
  });
  const lifted = new THREE.Matrix4();
  const saltPiece = (n, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      grains.forEach((g, i) => salt.setMatrixAt(i, k > 0 && g.fry < n ? lifted.makeTranslation(0, lift, 0).multiply(g.m) : ZERO));
      salt.instanceMatrix.needsUpdate = true;
    },
  });
  await step();

  // Cheddar: por tamaño, una capa apoyada sobre las papas de ese tamaño y dos o tres chorreadas entre ellas
  const cheeseMat = phys({ vertexColors: true, color: '#ffb020', roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, emissive: '#ff7a00', emissiveIntensity: 0.05 });
  const cheese = new THREE.Group();
  box.add(cheese);
  const cheeses = [];
  for (const [s, n] of COUNTS.entries()) {
    const near = FRIES.slice(0, n), layer = cheeseLayer((x, z) => near.reduce((m, f) => Math.max(m, fryTop(f, x, z)), FILL_Y + 0.02), 77 + s);
    const set = new THREE.Group(), mesh = new THREE.Mesh(layer.geo, cheeseMat);
    mesh.castShadow = mesh.receiveShadow = true;
    const drips = layer.drips.map((pts) => { const d = new THREE.Mesh(dripGeometry(pts), cheeseMat); d.castShadow = true; return d; });
    set.add(mesh, ...drips);
    set.visible = false;
    cheese.add(set);
    cheeses.push({ set, mesh, count: layer.count, drips });
    await step(); // un tamaño por tarea
  }
  // g de 0 a 1: la capa se abre desde el medio y después bajan las chorreadas
  const pourTo = (ch, g) => {
    ch.mesh.geometry.setDrawRange(0, Math.round(Math.min(1, g / 0.7) * (ch.count / 3)) * 3);
    const u = ramp(0.55, 1, g);
    ch.drips.forEach((d) => { d.visible = u > 0; d.geometry.setDrawRange(0, Math.round(u * DRIP_S) * DRIP_R * 6); });
  };
  const cheddarPiece = (s, delay) => ({
    delay,
    draw(lift, sx, sy, k, age) {
      const on = k > 0 && age >= 0;
      cheeses.forEach((q, i) => { q.set.visible = on && i === s; });
      if (on) pourTo(cheeses[s], Math.min(k, age / GROW)); // al irse se recoge
    },
  });

  // El potecito, al lado de la caja (afuera de box: no cambia con el tamaño)
  const pot = new THREE.Group(), cup = new THREE.Mesh(potGeometry(), mat({ vertexColors: true, roughness: 0.7 })), sauce = new THREE.Mesh(potSauceGeometry(), cheeseMat);
  cup.castShadow = cup.receiveShadow = sauce.receiveShadow = true;
  pot.add(cup, sauce, ao(0.4, 0.4));
  pot.position.set(0.78, 0, 0.42);
  pot.visible = false;
  group.add(pot);
  const solid = (mesh, y, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      mesh.visible = k > 0;
      mesh.position.y = y + lift;
      mesh.scale.set(sx * k, sy * k, sx * k);
    },
  });

  const pieces = createPieces(), cartonPiece = solid(carton, 0, 0), potPiece = solid(pot, 0, 0.1);
  let size = -1, sizeTl = null;
  return {
    group,
    // order: { cat (tamanos), it (cheddar), k (tamaño) }: más grande, más papas y la caja un poco más grande
    set({ cat, it, k }, animate) {
      const s = Math.min(Math.max(0, cat.tamanos.findIndex((t) => t.id === k)), COUNTS.length - 1), n = COUNTS[s];
      const list = [['caja', cartonPiece]];
      for (let i = 0; i < n; i++) list.push([`papa${i}`, fry(i, 0.25 + i * 0.03)]);
      const after = 0.25 + n * 0.03;
      list.push([`sal${n}`, saltPiece(n, after + 0.1)]);
      if (it.cheddar) list.push([`cheddar${n}`, cheddarPiece(s, after + 0.3)], ['pote', potPiece]);
      pieces.set(list, animate);
      const to = SCALES[s];
      sizeTl?.kill();
      if (animate && size >= 0 && s !== size) sizeTl = gsap.to(box.scale, { x: to, y: to, z: to, duration: 0.6, ease: 'back.out(2)' });
      else box.scale.setScalar(to);
      size = s;
    },
    tick: (dt) => pieces.tick(dt) || Boolean(sizeTl?.isActive()),
    warm(on) {
      carton.visible = pot.visible = on;
      cheeses.forEach((q, i) => { q.set.visible = on && i === 0; });
      if (on) pourTo(cheeses[0], 1);
      else pieces.redraw();
    },
  };
}
