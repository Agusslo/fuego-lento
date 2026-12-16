import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPieces } from './anim.js';
import { noise2, rng } from './noise.js';

// Hamburguesa hecha con código: cada capa es una malla que cae sobre la anterior, de abajo arriba, y se aplasta
// un poco al apoyarse. Las mallas se crean una vez (unas pocas de cada capa); armar otra solo las mueve.

const THICK = { panAbajo: 0.2, lechuga: 0.05, tomate: 0.055, carne: 0.15, queso: 0.025, panceta: 0.045, cebolla: 0.04, panArriba: 0.4 };
const POOL = { panAbajo: 1, lechuga: 2, tomate: 2, carne: 3, queso: 3, panceta: 2, cebolla: 2, panArriba: 1 };
const STAGGER = 0.13;
const CRUST = new THREE.Color('#c27a34'), TOP = new THREE.Color('#a85f22'), CRUMB = new THREE.Color('#f0d4a0');

const paint = (g, colorAt) => {
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { colorAt(c, pos.getX(i), pos.getY(i), pos.getZ(i)); col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};
const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

// Pan de abajo: corte con la miga arriba. Pan de arriba: cúpula tostada con la miga abajo
const bunBottom = () => paint(lathe([[0, 0], [0.66, 0], [0.72, 0.05], [0.74, 0.12], [0.71, 0.19], [0.66, 0.2], [0, 0.2]]),
  (c, x, y, z) => c.copy(y > 0.195 && Math.hypot(x, z) < 0.67 ? CRUMB : CRUST));
const DOME_R = 0.76, DOME_H = 0.36;
const domeY = (r) => 0.04 + DOME_H * Math.sqrt(Math.max(0, 1 - (r / DOME_R) ** 2));
const domeProfile = Array.from({ length: 13 }, (_, i) => {
  const a = ((i / 12) * Math.PI) / 2;
  return [DOME_R * Math.cos(a), 0.04 + DOME_H * Math.sin(a)];
});
const bunTop = () => paint(lathe([[0, 0], [0.7, 0], ...domeProfile]),
  (c, x, y) => (y < 0.005 ? c.copy(CRUMB) : c.copy(CRUST).lerp(TOP, Math.min(1, y / 0.4) ** 1.5)));

// Medallón: borde irregular y manchas de la plancha
function patty() {
  const g = lathe([[0, 0], [0.74, 0], [0.78, 0.04], [0.79, 0.08], [0.77, 0.12], [0.72, 0.15], [0, 0.15]], 40), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), k = 1 + 0.05 * (noise2(Math.atan2(z, x) * 2 + 9, pos.getY(i) * 3) - 0.5);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  g.computeVertexNormals();
  const char = new THREE.Color('#5c3018');
  return paint(g, (c, x, y, z) => c.set('#341a0c').lerp(char, Math.max(0, noise2(x * 9, z * 9 + y * 20) - 0.4) * 1.6));
}

// Feta de cheddar cuadrada: en el medio apoyada, las puntas caen derretidas por el borde
function cheese() {
  const g = new THREE.PlaneGeometry(1.2, 1.2, 18, 18).rotateX(-Math.PI / 2).rotateY(0.4), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, 0.012 - 1.1 * Math.max(0, Math.hypot(pos.getX(i), pos.getZ(i)) - 0.55) ** 1.4);
  g.computeVertexNormals();
  return g;
}

// Lechuga: disco ondulado que se pasa del pan
function lettuce() {
  const g = new THREE.RingGeometry(0.02, 0.88, 72, 6).rotateX(-Math.PI / 2), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z) / 0.88;
    pos.setY(i, 0.025 + 0.03 * Math.sin(Math.atan2(z, x) * 11) * r * r - 0.06 * Math.max(0, r - 0.8));
  }
  g.computeVertexNormals();
  return g;
}

const tomato = () => mergeGeometries([-0.3, 0.3].map((x) => new THREE.CylinderGeometry(0.36, 0.36, 0.05, 28).translate(x, 0.025, x * 0.3)));
const onion = () => mergeGeometries([0.55, 0.38, 0.22].map((r) => new THREE.TorusGeometry(r, 0.022, 6, 32).rotateX(Math.PI / 2).translate(0.05, 0.022, -0.04)));
const bacon = () => mergeGeometries([-0.2, 0.2].map((z, k) => {
  const g = new THREE.PlaneGeometry(1.3, 0.17, 30, 2).rotateX(-Math.PI / 2), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, 0.022 + 0.02 * Math.sin(pos.getX(i) * 11 + k * 2));
  g.computeVertexNormals();
  return g.rotateY(k ? 0.25 : -0.15).translate(0, 0, z);
}));

const LOOK = {
  panAbajo: [bunBottom, { vertexColors: true, roughness: 0.7 }],
  lechuga: [lettuce, { color: '#5d9b2f', roughness: 0.55, side: THREE.DoubleSide }],
  tomate: [tomato, { color: '#cf3a22', roughness: 0.3 }],
  carne: [patty, { vertexColors: true, roughness: 0.85 }],
  queso: [cheese, { color: '#f2a52a', roughness: 0.35, side: THREE.DoubleSide }],
  panceta: [bacon, { color: '#a8473a', roughness: 0.55, side: THREE.DoubleSide }],
  cebolla: [onion, { color: '#d79a5c', roughness: 0.4 }],
  panArriba: [bunTop, { vertexColors: true, roughness: 0.5 }],
};

/** Orden de una hamburguesa, de abajo arriba: verdes, cada carne con su queso encima, panceta y cebolla. */
export function stackOf(capas) {
  const n = (k) => capas.filter((c) => c === k).length, rep = (k) => Array(n(k)).fill(k);
  const meat = [];
  for (let i = 0; i < Math.max(n('carne'), n('queso')); i++) meat.push(...(i < n('carne') ? ['carne'] : []), ...(i < n('queso') ? ['queso'] : []));
  return ['panAbajo', ...rep('lechuga'), ...rep('tomate'), ...meat, ...rep('panceta'), ...rep('cebolla'), 'panArriba'];
}

// Sésamo: semillas instanciadas sobre la cúpula del pan de arriba, acostadas sobre la curva
function sesame(mat) {
  const r = rng(13), n = 46, seeds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4).scale(0.03, 0.014, 0.018), mat({ color: '#f3e2b4', roughness: 0.5 }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), lean = new THREE.Quaternion(), spin = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const rad = 0.62 * Math.sqrt(r()), a = r() * Math.PI * 2;
    q.setFromAxisAngle(Y, -a).multiply(lean.setFromAxisAngle(Z, -Math.asin(rad / DOME_R) * 0.9)).multiply(spin.setFromAxisAngle(Y, r() * Math.PI));
    seeds.setMatrixAt(i, m4.compose(new THREE.Vector3(rad * Math.cos(a), domeY(rad) + 0.004, rad * Math.sin(a)), q, one));
  }
  seeds.castShadow = true;
  return seeds;
}

export async function build({ mat, step }) {
  const group = new THREE.Group(), burger = new THREE.Group();
  burger.scale.setScalar(1.02);
  group.add(burger);
  const pools = {};
  for (const [k, [make, look]] of Object.entries(LOOK)) {
    const geo = make(), m = mat(look);
    pools[k] = Array.from({ length: POOL[k] }, () => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      burger.add(mesh);
      return mesh;
    });
    await step();
  }
  pools.panArriba[0].add(sesame(mat));

  const layer = (mesh, y, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      mesh.visible = k > 0;
      mesh.position.y = y + lift;
      mesh.scale.set(sx * k, sy * k, sx * k);
    },
  });
  const pieces = createPieces();
  return {
    group,
    // order: { it (capas), extras (capas que suman) }. La capa i apoya donde terminan las de abajo: misma base, misma pieza
    set({ it, extras }, animate) {
      const used = {}, list = [];
      let y = 0;
      stackOf([...it.capas, ...extras.flatMap((x) => x.capas ?? [])]).forEach((k, i) => {
        used[k] = (used[k] ?? -1) + 1;
        const mesh = pools[k][used[k]];
        if (!mesh) return; // más capas iguales que mallas: la de más no se dibuja
        list.push([`${i}${k}`, layer(mesh, y, i * STAGGER)]);
        y += THICK[k];
      });
      pieces.set(list, animate);
    },
    tick: (dt) => pieces.tick(dt),
    warm(on) {
      Object.values(pools).flat().forEach((m) => { m.visible = on; });
      if (!on) pieces.redraw();
    },
  };
}
