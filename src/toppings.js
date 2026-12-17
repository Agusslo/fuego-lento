import * as THREE from 'three';
import { rng, noise2 } from './noise.js';
import { drop, DROP_END, HEIGHT, MAX_STAGGER } from './anim.js';

// Toppings de la pizza: un InstancedMesh por tipo (un solo dibujo para todas las aceitunas de las dos mitades).
// Cada mitad usa su tramo de instancias; cambiar de gusto solo mueve matrices, nunca crea geometría.

const JITTER = 0.12; // dentro de un mismo tipo no caen todos juntos
const hex = (h) => new THREE.Color(h);

/**
 * Lámina con grosor (feta, tira, pluma, hoja): grilla t (a lo largo, 0..1) × s (a lo ancho, −1..1) que `at` lleva
 * a la cara de arriba, más un canto de `thick` hacia abajo con el color del borde algo más oscuro.
 * at(t, s) → [x, y, z]; color(t, s) → THREE.Color (colores por vértice, sin texturas).
 */
function sheet(nt, ns, at, color, thick) {
  const pos = [], col = [], idx = [], id = (i, j) => i * (ns + 1) + j;
  for (let i = 0; i <= nt; i++) for (let j = 0; j <= ns; j++) {
    pos.push(...at(i / nt, (j / ns) * 2 - 1));
    col.push(...color(i / nt, (j / ns) * 2 - 1).toArray());
  }
  for (let i = 0; i < nt; i++) for (let j = 0; j < ns; j++) idx.push(id(i, j), id(i + 1, j), id(i, j + 1), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
  // canto: vuelta al borde de la grilla, cada punto repetido arriba y abajo
  const ring = [];
  for (let i = 0; i < nt; i++) ring.push(id(i, 0));
  for (let j = 0; j < ns; j++) ring.push(id(nt, j));
  for (let i = nt; i > 0; i--) ring.push(id(i, ns));
  for (let j = ns; j > 0; j--) ring.push(id(0, j));
  const first = pos.length / 3;
  ring.forEach((k) => {
    const [x, y, z] = pos.slice(k * 3, k * 3 + 3), [r, g, b] = col.slice(k * 3, k * 3 + 3);
    pos.push(x, y, z, x, y - thick, z);
    col.push(r, g, b, r * 0.8, g * 0.8, b * 0.8);
  });
  for (let k = 0; k < ring.length; k++) {
    const a = first + k * 2, b = first + ((k + 1) % ring.length) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Lleva (t, s) a lo largo de una curva en el plano: centro en el arco de radio `bend` (0 = recta), ancho w(t)
const along = (len, bend, w, lift) => (t, s) => {
  const u = (t - 0.5) * len, half = (w(t) * s) / 2;
  if (!bend) return [u, lift(t, s), half];
  const a = u / bend, rr = bend - half;
  return [Math.sin(a) * rr, lift(t, s), bend - Math.cos(a) * rr];
};

// Jamón cocido: feta redonda y fina, borde irregular y ondulado, rosado con vetas más claras y la grasa del borde
function hamGeometry() {
  const R0 = 0.19, edge = (x, z) => 1 + 0.1 * (noise2(x * 9 + 3, z * 9) - 0.5) + 0.06 * Math.sin(Math.atan2(z, x) * 5);
  const pink = hex('#eb9f9a'), deep = hex('#de8582'), vein = hex('#f6cdc6'), fat = hex('#f7dcd2'), c = new THREE.Color();
  const disc = (t, s) => { const u = t * 2 - 1; return [u * Math.sqrt(1 - (s * s) / 2), s * Math.sqrt(1 - (u * u) / 2)]; };
  return sheet(18, 18, (t, s) => {
    const [u, v] = disc(t, s), k = R0 * edge(u, v), x = u * k, z = v * k, r = Math.hypot(u, v);
    return [x, 0.01 * Math.sin(x * 20 + 1) * Math.cos(z * 16) + 0.016 * r ** 3, z];
  }, (t, s) => {
    const [u, v] = disc(t, s), r = Math.hypot(u, v), n = noise2(u * 3 + 11, v * 3);
    c.copy(deep).lerp(pink, Math.min(1, r * 1.3)).lerp(vein, 0.75 * Math.max(0, 1 - Math.abs(n - 0.5) * 14));
    return c.lerp(fat, Math.max(0, (r - 0.85) / 0.15) * 0.8).clone();
  }, 0.01);
}

// Jamón crudo: tira ancha y fina, con pliegues, rojo rosado con la veta de grasa blanca de un lado
function crudoGeometry() {
  const meat = hex('#c24a5c'), light = hex('#d8707c'), fat = hex('#f4e6de'), c = new THREE.Color();
  return sheet(22, 10, along(0.4, 0.7, (t) => 0.17 * Math.sin(Math.PI * (0.15 + 0.7 * t)) * (1 + 0.1 * Math.sin(t * 13)), (t, s) => 0.016 * Math.sin(t * Math.PI * 2.2 + s) ** 2 + 0.008 * s * s),
    (t, s) => c.copy(meat).lerp(light, 0.7 * noise2(t * 7, s * 3 + 5)).lerp(fat, Math.min(1, Math.max(0, (s - 0.68) / 0.14))).clone(), 0.004);
}

// Morrón asado: tira carnosa y torcida, rojo oscuro con brillo, piel chamuscada en los bordes y alguna mancha negra
function pepperGeometry() {
  const red = hex('#a41d10'), bright = hex('#cf3a1f'), char = hex('#2a0d07'), c = new THREE.Color();
  return sheet(16, 6, along(0.36, 0.5, (t) => 0.11 * Math.max(0, Math.sin(Math.PI * (0.06 + 0.88 * t))) ** 0.3 * (1 + 0.1 * Math.sin(t * 11)), (t, s) => 0.006 * Math.sin(Math.PI * t) + 0.003 * (1 - s * s) + 0.002 * noise2(t * 9, s * 2)),
    (t, s) => {
      const burnt = Math.max(0, Math.abs(s) - 0.6) * 2 + Math.max(0, noise2(t * 9 + 2, s * 2) - 0.68) * 3;
      return c.copy(red).lerp(bright, 0.5 * (1 - s * s) * noise2(t * 5, 3)).lerp(char, Math.min(0.85, burnt)).clone();
    }, 0.007);
}

// Cebolla en pluma: media luna con grosor, blanca traslúcida y dorada en las puntas
function onionGeometry() {
  const white = hex('#f0dfa8'), ivory = hex('#dcbd78'), gold = hex('#bd7a30'), c = new THREE.Color();
  return sheet(16, 3, along(0.3, 0.12, (t) => 0.062 * Math.sin(Math.PI * t) ** 0.55 + 0.006, (t, s) => 0.008 * Math.sin(Math.PI * t)),
    (t, s) => c.copy(white).lerp(ivory, Math.abs(s) * 0.6).lerp(gold, Math.min(0.9, Math.max(0, 1 - Math.min(t, 1 - t) / 0.18) + Math.abs(s) * 0.15)).clone(), 0.012);
}

// Rúcula: hoja lobulada con la nervadura del medio y las laterales más claras, un poco curvada
function leafGeometry() {
  const green = hex('#4c8a2c'), dark = hex('#33671c'), rib = hex('#b4d07a'), c = new THREE.Color();
  const w = (t) => (t < 0.18 ? 0.014 : 0.13 * Math.max(0, Math.sin(Math.PI * ((t - 0.18) / 0.82))) ** 0.7 * (0.7 + 0.35 * Math.abs(Math.sin(4.5 * Math.PI * t))));
  return sheet(30, 10, along(0.38, 0.6, w, (t, s) => 0.035 * s * s + 0.025 * t * t),
    (t, s) => {
      const f = (((t * 7 - Math.abs(s) * 1.3) % 1) + 1) % 1, vein = Math.max(0, 1 - Math.min(f, 1 - f) * 8); // laterales en diagonal
      return c.copy(green).lerp(dark, Math.abs(s) * 0.5).lerp(rib, Math.max(Math.max(0, 1 - Math.abs(s) * 6), 0.55 * vein * (1 - Math.abs(s)))).clone();
    }, 0.003);
}

// Aceituna verde entera, acostada, con el hueco del carozo en una punta
function oliveGeometry() {
  const g = new THREE.SphereGeometry(1, 20, 14), pos = g.attributes.position, col = [];
  const green = hex('#76862c'), light = hex('#9aa84a'), hole = hex('#2a2a0c'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), pit = Math.max(0, (x - 0.72) / 0.28);
    pos.setXYZ(i, (x - pit * pit * 0.9) * 0.078, y * 0.052 + 0.044, z * 0.056); // el hueco se hunde hacia adentro
    col.push(...c.copy(green).lerp(light, Math.max(0, y) * 0.4).lerp(hole, Math.min(1, pit * 1.6)).toArray());
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Rodaja de aceituna: anillo con la cara cortada clara y la piel verde oscura afuera
function oliveSliceGeometry() {
  const prof = [[0.018, 0], [0.017, 0.014], [0.022, 0.017], [0.046, 0.017], [0.053, 0.011], [0.052, 0]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 24), pos = g.attributes.position, col = [];
  const flesh = hex('#b4b65a'), skin = hex('#56631c'), pit = hex('#6b5a2a'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    col.push(...c.copy(flesh).lerp(skin, Math.max(0, (r - 0.044) / 0.008)).lerp(pit, Math.max(0, (0.024 - r) / 0.006)).toArray());
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// n: cuántos por mitad. y: alto sobre la capa de abajo (negativo: hundido en el queso). free: puede pisar a otros.
// from: aparece con otro topping (las rodajas vienen con las aceitunas). rough baja: brillo de aceite.
const KINDS = {
  tomate: { n: 5, y: -0.002, color: '#d2391f', rough: 0.35, make: () => new THREE.CylinderGeometry(0.15, 0.15, 0.022, 22) },
  jamon: { n: 7, y: 0.004, rough: 0.5, make: hamGeometry },
  crudo: { n: 6, y: 0.003, free: true, rough: 0.45, make: crudoGeometry },
  morron: { n: 6, y: 0.009, free: true, rough: 0.22, make: pepperGeometry },
  cebolla: { n: 30, y: 0.006, free: true, rough: 0.3, glow: '#3a2608', make: onionGeometry },
  aceitunas: { n: 4, y: -0.012, rough: 0.16, make: oliveGeometry },
  rodajas: { n: 3, y: -0.004, from: 'aceitunas', rough: 0.25, make: oliveSliceGeometry },
  rucula: { n: 16, y: 0.012, free: true, tilt: 0.35, rough: 0.6, make: leafGeometry },
};
const ORDER = Object.keys(KINDS); // orden en que caen
const GROUPS = [...new Set(ORDER.map((k) => KINDS[k].from ?? k))];
const STEP = (MAX_STAGGER - JITTER) / (GROUPS.length - 1); // un tipo de topping detrás del otro, como el pizzero

/**
 * Lugares para los toppings en la mitad h (z < 0 la 0, z > 0 la 1), lejos de la línea del medio:
 * `fixed` no se pisan entre sí; `random` da uno cualquiera.
 */
export function sampleHalf(h, maxR, seed) {
  const r = rng(seed), MIN = 0.2, EDGE = 0.07;
  const random = (rnd) => {
    for (;;) {
      const x = (rnd() * 2 - 1) * maxR, z = (h ? 1 : -1) * (EDGE + rnd() * (maxR - EDGE));
      if (Math.hypot(x, z) <= maxR) return [x, z];
    }
  };
  const fixed = [];
  for (let k = 0; k < 4000 && fixed.length < 60; k++) {
    const p = random(r);
    if (fixed.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= MIN)) fixed.push(p);
  }
  return { fixed, random };
}

/** @param {(o: object) => THREE.Material} mat: fábrica de materiales del producto (recorte y fundido) */
export function createToppings(mat) {
  const by = {}, ZERO = new THREE.Matrix4().makeScale(0, 0, 0), tone = rng(3), c = new THREE.Color();
  for (const k of ORDER) {
    const d = KINDS[k], geo = d.make();
    if (!geo.attributes.color) geo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(geo.attributes.position.count).fill(new THREE.Color(d.color).toArray()).flat(), 3));
    const look = { vertexColors: true, roughness: d.rough, side: THREE.DoubleSide, emissive: d.glow ?? '#000000' }; // glow: la luz que pasa (cebolla traslúcida)
    const m = new THREE.InstancedMesh(geo, mat(look), d.n * 2); // todos el mismo programa: se compila una vez
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false; // se mueven: el volumen de las instancias no se recalcula
    for (let i = 0; i < d.n * 2; i++) {
      m.setMatrixAt(i, ZERO);
      m.setColorAt(i, c.setScalar(0.88 + 0.16 * tone())); // cada pedazo con su tono
    }
    by[k] = m;
  }

  /** Esconde los toppings de la mitad h. */
  function clear(h) {
    for (const k of ORDER) {
      const m = by[k], n = KINDS[k].n;
      for (let i = h * n; i < h * n + n; i++) m.setMatrixAt(i, ZERO);
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /** Reparte en la mitad h los toppings de la lista; top(x, z) es el alto de la capa en ese punto. */
  function place(h, toppings, spots, top) {
    const r = rng([...toppings.join()].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, h + 7)), items = []; // mismo gusto, mismo lugar
    const groups = GROUPS.filter((g) => toppings.includes(g));
    let si = 0;
    ORDER.filter((k) => toppings.includes(KINDS[k].from ?? k)).forEach((k) => {
      const d = KINDS[k], order = groups.indexOf(d.from ?? k);
      for (let i = 0; i < d.n; i++) {
        const p = d.free ? spots.random(r) : spots.fixed[si++];
        if (!p) break;
        const [x, z] = p, tilt = d.tilt ?? 0;
        const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * tilt, r() * Math.PI * 2, (r() - 0.5) * tilt));
        items.push({
          mesh: by[k], i: h * d.n + i,
          pos: new THREE.Vector3(x, top(x, z) + d.y + i * 0.0012, z), quat, s: 0.8 + 0.4 * r(), // un poco más alto cada uno: si se pisan no titilan
          delay: order * STEP + r() * JITTER,
        });
      }
    });
    return items;
  }

  // Pose de cada uno: 'out' se levanta y achica (t de 1 a 0); 'in' cae y se aplasta un poco al tocar (t en segundos)
  const p = new THREE.Vector3(), sc = new THREE.Vector3(), m4 = new THREE.Matrix4(), touched = new Set();
  function update(items, mode, t) {
    for (const it of items) {
      if (mode === 'out') {
        p.copy(it.pos).setY(it.pos.y + (1 - t) * 0.5);
        sc.setScalar(it.s * t);
      } else {
        const d = drop(t - it.delay);
        p.copy(it.pos).setY(it.pos.y + HEIGHT * (d?.y ?? 0));
        if (d) sc.set(it.s * d.sx, it.s * d.sy, it.s * d.sx); else sc.setScalar(0);
      }
      it.mesh.setMatrixAt(it.i, m4.compose(p, it.quat, sc));
      touched.add(it.mesh);
    }
    touched.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    touched.clear();
  }

  return { meshes: Object.values(by), clear, place, update, ALL: GROUPS, END: MAX_STAGGER + DROP_END };
}
