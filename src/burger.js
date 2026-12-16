import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPieces } from './anim.js';
import { noise2, rng, ramp } from './noise.js';

// Hamburguesa hecha con código: cada capa es una malla que cae sobre la anterior, de abajo arriba, y se aplasta
// un poco al apoyarse. Las mallas se crean una vez (unas pocas de cada capa); armar otra solo las mueve.

const THICK = { panAbajo: 0.2, lechuga: 0.05, tomate: 0.055, carne: 0.15, queso: 0.025, panceta: 0.045, cebolla: 0.04, panArriba: 0.4 };
const POOL = { panAbajo: 1, lechuga: 2, tomate: 2, carne: 3, queso: 3, panceta: 2, cebolla: 2, panArriba: 1 };
const STAGGER = 0.13;
const CRUST = new THREE.Color('#c98236'), TOP = new THREE.Color('#a35a1e'), DARK = new THREE.Color('#7e4013'), CRUMB = new THREE.Color('#f0d4a0'), PORE = new THREE.Color('#d6b37c');

const paint = (g, colorAt) => {
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { colorAt(c, pos.getX(i), pos.getY(i), pos.getZ(i)); col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
};
const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

// Pan de abajo: corte con la miga arriba. Pan de arriba: cúpula de brioche (con brillo de huevo) y la miga abajo
const bunBottom = () => paint(lathe([[0, 0], [0.66, 0], [0.72, 0.05], [0.74, 0.12], [0.71, 0.19], [0.66, 0.2], [0.3, 0.2], [0, 0.2]], 72),
  (c, x, y, z) => (y > 0.195 && Math.hypot(x, z) < 0.67 ? c.copy(CRUMB).lerp(PORE, ramp(0.6, 0.75, noise2(x * 30, z * 30)) * 0.7) : c.copy(CRUST).lerp(TOP, 0.3 * noise2(x * 5, z * 5 + y * 9))));
const DOME_R = 0.76, DOME_H = 0.36;
const domeY = (r) => 0.04 + DOME_H * Math.sqrt(Math.max(0, 1 - (r / DOME_R) ** 2));
const domeProfile = Array.from({ length: 25 }, (_, i) => {
  const a = ((i / 24) * Math.PI) / 2;
  return [DOME_R * Math.cos(a), 0.04 + DOME_H * Math.sin(a)];
});
function bunTop() {
  const g = lathe([[0, 0], [0.7, 0], ...domeProfile], 96), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { // brioche: la cúpula no es perfecta
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.025 * (noise2(Math.atan2(z, x) * 3 + 2, y * 4) - 0.5);
    pos.setXYZ(i, x * k, y * (1 + 0.04 * (noise2(x * 3, z * 3) - 0.5)), z * k);
  }
  g.computeVertexNormals();
  return paint(g, (c, x, y, z) => (y < 0.005 ? c.copy(CRUMB) : c.copy(CRUST).lerp(TOP, Math.min(1, y / 0.4) ** 1.3).lerp(DARK, 0.35 * ramp(0.5, 0.8, noise2(x * 4, z * 4)) * Math.min(1, y / 0.3))));
}

// Medallón: borde irregular con bultos, la cara de arriba despareja y las marcas de la parrilla
function patty() {
  const prof = [[0, 0], [0.74, 0], [0.78, 0.04], [0.79, 0.08], [0.77, 0.12], [0.72, 0.15]];
  for (let i = 1; i <= 8; i++) prof.push([0.72 * (1 - i / 8), 0.15]);
  const g = lathe(prof, 96), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), th = Math.atan2(z, x);
    const k = 1 + 0.09 * (noise2(th * 3 + 9, y * 6) - 0.5) + 0.04 * (noise2(th * 11, y * 14 + 3) - 0.5);
    pos.setXYZ(i, x * k, y > 0.14 ? y + 0.018 * (noise2(x * 7, z * 7) - 0.5) : y, z * k);
  }
  g.computeVertexNormals();
  const meat = new THREE.Color('#3a1d0e'), crust = new THREE.Color('#5c3018'), grill = new THREE.Color('#140804');
  return paint(g, (c, x, y, z) => {
    const line = y > 0.13 ? Math.exp(-(((((x * 0.8 + z * 0.6) * 4.2) % 1 + 1) % 1 - 0.5) ** 2) / 0.008) : 0; // rayas en diagonal
    return c.copy(meat).lerp(crust, Math.max(0, noise2(x * 9, z * 9 + y * 20) - 0.35) * 1.5).lerp(grill, line * 0.85);
  });
}

// Feta de cheddar: apoyada en el medio; pasado el borde de la carne baja pegada al costado y las puntas cuelgan
function cheese() {
  const g = new THREE.PlaneGeometry(1.24, 1.24, 40, 40).rotateX(-Math.PI / 2).rotateY(0.4), pos = g.attributes.position, EDGE = 0.74;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z), over = Math.max(0, r - EDGE);
    const hang = over * (2.4 + 1.4 * noise2(Math.atan2(z, x) * 4, 1)), pull = over ? (EDGE + over * 0.25) / r : 1;
    pos.setXYZ(i, x * pull, 0.012 + 0.006 * noise2(x * 6, z * 6) - Math.min(0.17, hang), z * pull);
  }
  g.computeVertexNormals();
  return g;
}

// Lechuga: hoja ondulada que se pasa del pan, con el borde rizado y las nervaduras más claras
function lettuce() {
  const g = new THREE.RingGeometry(0.02, 0.9, 120, 10).rotateX(-Math.PI / 2), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z) / 0.9, th = Math.atan2(z, x);
    pos.setY(i, 0.025 + (0.03 * Math.sin(th * 11) + 0.018 * Math.sin(th * 29 + 1) + 0.01 * Math.sin(th * 53)) * r * r - 0.07 * Math.max(0, r - 0.78));
  }
  g.computeVertexNormals();
  const leaf = new THREE.Color('#4f8f27'), vein = new THREE.Color('#a8d16b'), edge = new THREE.Color('#3d7a1e');
  return paint(g, (c, x, y, z) => {
    const th = Math.atan2(z, x), r = Math.hypot(x, z) / 0.9;
    return c.copy(leaf).lerp(edge, r ** 3).lerp(vein, 0.6 * Math.exp(-((Math.sin(th * 9) ** 2) / 0.01)) * (1 - r));
  });
}

// Tomate: la cara de corte es una textura (piel, carne, celdas con gel y semillas); el costado toma el rojo del borde
function tomatoTexture() {
  const N = 256, cv = Object.assign(document.createElement('canvas'), { width: N, height: N }), x = cv.getContext('2d'), r = rng(8);
  x.fillStyle = '#c4281a'; x.fillRect(0, 0, N, N);
  x.fillStyle = '#d9412a'; x.beginPath(); x.arc(128, 128, 118, 0, Math.PI * 2); x.fill();
  for (let k = 0; k < 5; k++) { // celdas con gel y semillas
    const a = (k / 5) * Math.PI * 2 + 0.3;
    x.save(); x.translate(128, 128); x.rotate(a);
    x.fillStyle = '#ef7b4a'; x.beginPath(); x.ellipse(62, 0, 40, 26, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#f6c26b';
    for (let s = 0; s < 7; s++) { x.beginPath(); x.ellipse(50 + r() * 28, (r() - 0.5) * 30, 5, 3, r() * 3, 0, Math.PI * 2); x.fill(); }
    x.restore();
  }
  x.fillStyle = '#e8573a'; x.beginPath(); x.arc(128, 128, 20, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const tomato = () => mergeGeometries([-0.3, 0.3].map((x) => {
  const top = new THREE.CircleGeometry(0.36, 40).rotateX(-Math.PI / 2).translate(0, 0.05, 0), side = new THREE.CylinderGeometry(0.36, 0.36, 0.05, 40, 1, true).translate(0, 0.025, 0);
  side.attributes.uv.array.fill(0.01); // el costado toma el rojo de la esquina de la textura
  return mergeGeometries([top, side]).rotateY(x * 3).translate(x, 0, x * 0.3);
}));
const onion = () => mergeGeometries([0.55, 0.38, 0.22].map((r) => new THREE.TorusGeometry(r, 0.022, 6, 32).rotateX(Math.PI / 2).translate(0.05, 0.022, -0.04)));
const bacon = () => mergeGeometries([-0.2, 0.2].map((z, k) => {
  const g = new THREE.PlaneGeometry(1.3, 0.17, 30, 2).rotateX(-Math.PI / 2), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, 0.022 + 0.02 * Math.sin(pos.getX(i) * 11 + k * 2));
  g.computeVertexNormals();
  return g.rotateY(k ? 0.25 : -0.15).translate(0, 0, z);
}));

// Cada capa: geometría y material (phys: brillo de huevo en el pan, queso derretido)
const LOOK = {
  panAbajo: [bunBottom, { vertexColors: true, roughness: 0.7 }],
  lechuga: [lettuce, { vertexColors: true, roughness: 0.5, side: THREE.DoubleSide }],
  tomate: [tomato, { map: tomatoTexture, roughness: 0.28 }],
  carne: [patty, { vertexColors: true, roughness: 0.8 }],
  queso: [cheese, { color: '#f5a524', roughness: 0.35, side: THREE.DoubleSide, clearcoat: 0.4, clearcoatRoughness: 0.3, emissive: '#ff8a00', emissiveIntensity: 0.06 }],
  panceta: [bacon, { color: '#a8473a', roughness: 0.55, side: THREE.DoubleSide }],
  cebolla: [onion, { color: '#d79a5c', roughness: 0.4 }],
  panArriba: [bunTop, { vertexColors: true, roughness: 0.45, clearcoat: 0.55, clearcoatRoughness: 0.35 }],
};

/** Orden de una hamburguesa, de abajo arriba: verdes, cada carne con su queso encima, panceta y cebolla. */
export function stackOf(capas) {
  const n = (k) => capas.filter((c) => c === k).length, rep = (k) => Array(n(k)).fill(k);
  const meat = [];
  for (let i = 0; i < Math.max(n('carne'), n('queso')); i++) meat.push(...(i < n('carne') ? ['carne'] : []), ...(i < n('queso') ? ['queso'] : []));
  return ['panAbajo', ...rep('lechuga'), ...rep('tomate'), ...meat, ...rep('panceta'), ...rep('cebolla'), 'panArriba'];
}

// Sésamo: semillas instanciadas sobre la cúpula del pan de arriba, acostadas sobre la curva
// Repartidas como caen de verdad: sin pisarse (distancia mínima), más en el medio, de tamaño y tono distintos
function sesame(mat) {
  const r = rng(13), seeds = [], MIN = 0.055;
  for (let k = 0; k < 3000 && seeds.length < 70; k++) {
    const rad = 0.64 * r() ** 0.6, a = r() * Math.PI * 2, x = rad * Math.cos(a), z = rad * Math.sin(a);
    if (seeds.every((q) => Math.hypot(q.x - x, q.z - z) > MIN * (0.7 + r() * 0.6))) seeds.push({ x, z, rad, a });
  }
  const n = seeds.length, mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4).scale(0.03, 0.013, 0.017), mat({ roughness: 0.45 }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), lean = new THREE.Quaternion(), spin = new THREE.Quaternion(), c = new THREE.Color();
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), sc = new THREE.Vector3();
  seeds.forEach(({ x, z, rad, a }, i) => {
    q.setFromAxisAngle(Y, -a).multiply(lean.setFromAxisAngle(Z, -Math.asin(Math.min(0.99, rad / DOME_R)) * 0.9)).multiply(spin.setFromAxisAngle(Y, r() * Math.PI * 2));
    mesh.setMatrixAt(i, m4.compose(new THREE.Vector3(x, domeY(rad) + 0.004, z), q, sc.setScalar(0.75 + r() * 0.5)));
    mesh.setColorAt(i, c.set('#f3e2b4').lerp(new THREE.Color('#d9b878'), r() * 0.6));
  });
  const seedsMesh = mesh;
  seedsMesh.castShadow = true;
  return seedsMesh;
}

export async function build({ mat, phys, ao, step }) {
  const group = new THREE.Group(), burger = new THREE.Group();
  burger.scale.setScalar(1.02);
  group.add(burger, ao(2.1, 2.1));
  const pools = {};
  for (const [k, [make, look]] of Object.entries(LOOK)) {
    const o = { ...look, ...(look.map ? { map: look.map() } : {}) };
    const geo = make(), m = 'clearcoat' in o ? phys(o) : mat(o);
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
