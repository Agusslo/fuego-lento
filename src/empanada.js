import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPieces } from './anim.js';
import { noise2, rng } from './noise.js';

// Empanadas al horno, hechas con código: media luna de masa con brillo de huevo y el repulgue del gusto
// (trenza, pellizco o tenedor). Hasta 12 en dos instancias por malla: cambiar de gusto o de cantidad solo mueve matrices.

const R = 0.62; // radio de la media luna
const H = 0.3; // alto de la masa en el medio
const BACK = 0.32; // cuánto se achica la parte del doblez (atrás)
const MAX = 12;
const HERO_S = 1.5, MANY_S = 0.84; // escala de una sola y de varias
const STAGGER = 0.07;

// La media luna: una cúpula torneada cuya mitad de atrás se aplasta hacia el doblez. Gris (el color lo pone el tono del gusto)
function bodyGeometry() {
  const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(R * 0.97, 0)];
  for (let i = 0; i <= 16; i++) {
    const a = (Math.PI / 2) * (1 - i / 16);
    prof.push(new THREE.Vector2(R * Math.sin(a), 0.02 + H * Math.cos(a) ** 0.75));
  }
  const g = new THREE.LatheGeometry(prof, 64);
  g.deleteAttribute('uv');
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const puff = 1 + 0.06 * (noise2(x * 5 + 3, z * 5) - 0.5);
    pos.setXYZ(i, x, y * puff, (z < 0 ? z * BACK : z) - (R * (1 - BACK)) / 2);
    // horneado: más tostado arriba y en manchas, más claro abajo
    const top = y / (H + 0.02), blotch = Math.max(0, noise2(x * 7, z * 7 + 5) - 0.45) * 2;
    const shade = 1.02 - 0.2 * top ** 1.5 - 0.3 * blotch * top;
    col.set([shade, shade, shade], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// El repulgue: bollitos a lo largo del borde curvo (adelante). n: cuántos; size: largo (a lo largo del borde), ancho (hacia afuera) y alto; twist: giro sobre el borde
const ARC = 0.46 * Math.PI; // de un costado al otro, sin llegar al doblez
const rimGeometry = ({ n, size: [l, w, h], twist, y, out }) => mergeGeometries(Array.from({ length: n }, (_, i) => {
  const phi = -ARC + (2 * ARC * (i + 0.5)) / n, r = R * out;
  return new THREE.SphereGeometry(1, 8, 5)
    .scale(l, h, w)
    .rotateY(twist)
    .rotateY(phi) // x queda tangente al borde y z hacia afuera
    .translate(r * Math.sin(phi), y, r * Math.cos(phi) - (R * (1 - BACK)) / 2);
}));
const RIMS = {
  trenza: { n: 22, size: [0.075, 0.05, 0.05], twist: 0.8, y: 0.04, out: 1 }, // cordón trenzado
  pellizco: { n: 15, size: [0.05, 0.065, 0.06], twist: 0, y: 0.04, out: 0.98 }, // pliegues pellizcados, hacia afuera
  tenedor: { n: 34, size: [0.014, 0.05, 0.022], twist: 0, y: 0.03, out: 0.97 }, // marcas del tenedor sobre el borde aplastado
};

// Dónde va cada una: una sola grande en el medio; varias en ronda (con el doblez hacia adentro), el centro y arriba
function slots() {
  const out = [], ring = [0, 3, 1, 4, 2, 5]; // así 2, 4 y 6 quedan parejas
  ring.forEach((k) => {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    out.push({ x: 0.95 * Math.sin(a), y: 0, z: 0.95 * Math.cos(a), yaw: a });
  });
  out.push({ x: 0, y: 0, z: -0.05, yaw: 2.6 });
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.9;
    out.push({ x: 0.5 * Math.sin(a), y: H * MANY_S * 0.92, z: 0.5 * Math.cos(a), yaw: a + 0.25 });
  }
  return out;
}

export async function build({ mat, step }) {
  const group = new THREE.Group();
  const body = new THREE.InstancedMesh(bodyGeometry(), mat({ vertexColors: true, roughness: 0.36 }), MAX); // pintada con huevo: brilla
  await step();
  const rims = {};
  for (const [k, d] of Object.entries(RIMS)) {
    rims[k] = new THREE.InstancedMesh(rimGeometry(d), mat({ roughness: 0.42 }), MAX);
    await step();
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), white = new THREE.Color(1, 1, 1);
  for (const m of [body, ...Object.values(rims)]) {
    for (let i = 0; i < MAX; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, white); } // instanceColor desde el principio: el shader ya lo trae
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
  }

  const SLOTS = slots(), jitter = rng(5), JIT = SLOTS.map(() => [(jitter() - 0.5) * 0.3, 0.95 + jitter() * 0.1]);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color(), rimTint = new THREE.Color();
  // Una empanada en el lugar i: cuerpo y repulgue se mueven juntos y toman el tono del gusto
  const piece = (i, hero, style, tono, delay) => {
    const sl = hero ? { x: 0, y: 0, z: 0.05, yaw: -0.35 } : SLOTS[i], s = (hero ? HERO_S : MANY_S) * JIT[i][1];
    q.setFromAxisAngle(up, sl.yaw + JIT[i][0]);
    const quat = q.clone(), rim = rims[style];
    return {
      delay,
      draw(lift, sx, sy, k) {
        p.set(sl.x, sl.y + lift, sl.z);
        sc.set(s * sx * k, s * sy * k, s * sx * k);
        m4.compose(p, quat, sc);
        tint.set(tono);
        rimTint.copy(tint).multiplyScalar(0.8);
        body.setMatrixAt(i, m4);
        body.setColorAt(i, tint);
        rim.setMatrixAt(i, m4);
        rim.setColorAt(i, rimTint);
        for (const m of [body, rim]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
      },
    };
  };

  const pieces = createPieces();
  return {
    group,
    // order: { it (repulgue, tono), k ('u' o 'd'), qty }: la docena son 12, sueltas una por unidad
    set({ it, k, qty }, animate) {
      const n = k === 'd' ? MAX : Math.min(qty, MAX), hero = n === 1;
      pieces.set(Array.from({ length: n }, (_, i) => [`${it.repulgue}${it.tono}${hero}${i}`, piece(i, hero, it.repulgue, it.tono, i * STAGGER)]), animate);
    },
    tick: (dt) => pieces.tick(dt),
  };
}
