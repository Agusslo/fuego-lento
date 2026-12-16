import * as THREE from 'three';
import { rng } from './noise.js';
import { drop, DROP_END, HEIGHT, MAX_STAGGER } from './anim.js';

// Toppings de la pizza: un InstancedMesh por tipo (un solo dibujo para todas las aceitunas de las dos mitades).
// Cada mitad usa su tramo de instancias; cambiar de gusto solo mueve matrices, nunca crea geometría.

const JITTER = 0.12; // dentro de un mismo tipo no caen todos juntos

function hamGeometry() {
  const r = rng(11), pts = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, rad = 0.15 * (0.78 + 0.4 * r());
    pts.push(new THREE.Vector2(Math.cos(a) * rad, Math.sin(a) * rad));
  }
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  shape.splineThru([...pts.slice(1), pts[0]]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.01, bevelSegments: 1, curveSegments: 5 });
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + 0.016 * Math.sin(pos.getX(i) * 15) * Math.cos(pos.getZ(i) * 11)); // feta ondulada
  g.computeVertexNormals();
  return g;
}

function leafGeometry() {
  const L = 0.32, side = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    side.push(new THREE.Vector2(t * L, 0.06 * Math.sin(Math.PI * t) ** 0.8 * (1 + 0.45 * Math.sin(5 * Math.PI * t)))); // lóbulos de rúcula
  }
  const g = new THREE.ShapeGeometry(new THREE.Shape([...side, ...side.slice(1, -1).reverse().map((p) => new THREE.Vector2(p.x, -p.y))]));
  g.translate(-L / 2, 0, 0);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, 0.5 * pos.getX(i) ** 2 + 2 * pos.getZ(i) ** 2); // hoja curvada
  g.computeVertexNormals();
  return g;
}

// n: cuántos por mitad. y: alto sobre la capa de abajo. free: puede pisar a otros (queso gratinado, hojas encima)
const KINDS = {
  muzzarella: { n: 6, y: -0.006, free: true, color: '#e3ad5f', rough: 0.36, make: () => new THREE.SphereGeometry(0.075, 12, 6).scale(1, 0.22, 1) }, // burbujas gratinadas
  tomate: { n: 5, y: -0.002, color: '#d2391f', rough: 0.35, make: () => new THREE.CylinderGeometry(0.15, 0.15, 0.022, 22) },
  jamon: { n: 7, y: 0.004, tilt: 0.1, color: '#da8f87', rough: 0.55, make: hamGeometry },
  morron: { n: 6, y: 0.008, color: '#c0261a', rough: 0.3, make: () => new THREE.TorusGeometry(0.13, 0.022, 6, 16, 1.7).rotateX(Math.PI / 2).scale(1, 0.5, 1) },
  cebolla: { n: 10, y: 0.006, color: '#efe1e4', rough: 0.3, make: () => new THREE.TorusGeometry(0.11, 0.013, 5, 20, 2.5).rotateX(Math.PI / 2).scale(1, 0.6, 1) },
  aceitunas: { n: 4, y: 0.016, color: '#3f4a18', rough: 0.25, coat: true, make: () => new THREE.TorusGeometry(0.058, 0.03, 8, 16).rotateX(Math.PI / 2).scale(1, 0.75, 1) },
  rucula: { n: 14, y: 0.03, free: true, tilt: 0.4, double: true, color: '#3e7a2a', rough: 0.55, make: leafGeometry },
};
const ORDER = Object.keys(KINDS); // orden en que caen
const STEP = (MAX_STAGGER - JITTER) / (ORDER.length - 1); // un tipo de topping detrás del otro, como el pizzero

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

/** @param {(o: object) => THREE.Material} mat, phys: fábricas de materiales del producto (recorte y fundido); phys para brillo */
export function createToppings(mat, phys) {
  const by = {}, ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const k of ORDER) {
    const d = KINDS[k];
    const look = { color: d.color, roughness: d.rough, side: d.double ? THREE.DoubleSide : THREE.FrontSide };
    const m = new THREE.InstancedMesh(d.make(), d.coat ? phys({ ...look, clearcoat: 1, clearcoatRoughness: 0.12 }) : mat(look), d.n * 2); // aceitunas: brillo de aceite
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false; // se mueven: el volumen de las instancias no se recalcula
    for (let i = 0; i < d.n * 2; i++) m.setMatrixAt(i, ZERO);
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
    let si = 0;
    ORDER.filter((k) => toppings.includes(k)).forEach((k, order) => {
      const d = KINDS[k];
      for (let i = 0; i < d.n; i++) {
        const p = d.free ? spots.random(r) : spots.fixed[si++];
        if (!p) break;
        const [x, z] = p, tilt = d.tilt ?? 0;
        const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * tilt, r() * Math.PI * 2, (r() - 0.5) * tilt));
        items.push({
          mesh: by[k], i: h * d.n + i,
          pos: new THREE.Vector3(x, top(x, z) + d.y, z), quat, s: 0.85 + 0.3 * r(),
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

  return { meshes: Object.values(by), clear, place, update, ALL: ORDER, END: MAX_STAGGER + DROP_END };
}
