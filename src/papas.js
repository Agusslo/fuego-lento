import * as THREE from 'three';
import gsap from 'gsap';
import { createPieces } from './anim.js';
import { noise2, rng } from './noise.js';

// Papas fritas hechas con código: caja de cartón a rayas, bastones instanciados que caen adentro de a uno
// (más cuanto más grande el tamaño) y, si llevan, el cheddar que cae encima y se aplasta.

const BOX_H = 0.85, BOX_B = 0.4, BOX_T = 0.54; // alto y medio lado abajo y arriba
const MAX_FRIES = 34;
const COUNTS = [16, 24, 34]; // por tamaño, de chico a grande
const SCALES = [0.74, 0.82, 0.9]; // la caja es alta: así entra en el cuadro de la cámara
const RED = new THREE.Color('#c8321f'), WHITE = new THREE.Color('#f4ead8');

// Caja: un torno de muchos lados llevado a planta cuadrada, abierto arriba; rayas verticales con color por cara (bordes nítidos)
function boxGeometry() {
  const prof = [[0, 0.002], [BOX_B, 0.002], [BOX_T, BOX_H]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(prof, 64).toNonIndexed(), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z), m = Math.max(Math.abs(x), Math.abs(z));
    if (m > 1e-6) { pos.setX(i, (x * r) / m); pos.setZ(i, (z * r) / m); }
  }
  const col = new Float32Array(pos.count * 3);
  for (let t = 0; t < pos.count; t += 3) {
    let cx = 0, cz = 0, cy = 0;
    for (let v = t; v < t + 3; v++) { cx += pos.getX(v); cy += pos.getY(v); cz += pos.getZ(v); }
    const along = Math.abs(cx) > Math.abs(cz) ? cz / Math.abs(cx) : cx / Math.abs(cz); // de -1 a 1 sobre cada cara
    const c = cy / 3 > BOX_H - 0.08 || cy / 3 < 0.01 ? WHITE : Math.floor((along + 1) * 3.5) % 2 ? RED : WHITE; // borde blanco arriba
    for (let v = t; v < t + 3; v++) col.set([c.r, c.g, c.b], v * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Cheddar: una gota aplastada con borde irregular
function cheddarGeometry() {
  const g = new THREE.SphereGeometry(0.3, 28, 12), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.25 * (noise2(Math.atan2(z, x) * 1.6 + 4, 2) - 0.5);
    pos.setXYZ(i, x * k, y * (y > 0 ? 0.35 : 0.12), z * k);
  }
  g.computeVertexNormals();
  return g;
}

export async function build({ mat, step }) {
  const group = new THREE.Group(), box = new THREE.Group();
  box.rotation.y = 0.5;
  group.add(box);
  const carton = new THREE.Mesh(boxGeometry(), mat({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
  await step();
  const fries = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.66, 0.07), mat({ roughness: 0.55 }), MAX_FRIES);
  const cheddar = new THREE.Mesh(cheddarGeometry(), mat({ color: '#f5a623', roughness: 0.25 }));
  for (const m of [carton, fries, cheddar]) { m.castShadow = m.receiveShadow = true; box.add(m); }
  fries.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fries.frustumCulled = false;
  cheddar.visible = carton.visible = false;

  // Bastones: lugar, inclinación y tono fijos; los primeros son los de la caja chica, así al agrandar solo caen los que faltan
  const r = rng(31), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color();
  const FRIES = Array.from({ length: MAX_FRIES }, (_, i) => {
    const a = r() * Math.PI * 2, rad = 0.34 * Math.sqrt(r());
    fries.setMatrixAt(i, ZERO);
    fries.setColorAt(i, c.set('#f0b443').lerp(new THREE.Color('#c98325'), r() * 0.45));
    return {
      x: rad * Math.cos(a), z: rad * Math.sin(a), y: 0.58 + r() * 0.24,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.8, r() * Math.PI, (r() - 0.5) * 0.8)),
    };
  });
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const fry = (i, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      const f = FRIES[i];
      p.set(f.x, f.y + lift, f.z);
      fries.setMatrixAt(i, m4.compose(p, f.q, sc.set(sx * k, sy * k, sx * k)));
      fries.instanceMatrix.needsUpdate = true;
    },
  });
  const solid = (mesh, y, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      mesh.visible = k > 0;
      mesh.position.y = y + lift;
      mesh.scale.set(sx * k, sy * k, sx * k);
    },
  });

  const pieces = createPieces(), cartonPiece = solid(carton, 0, 0), cheddarPiece = solid(cheddar, 1.12, 1.05);
  let size = -1, sizeTl = null;
  return {
    group,
    // order: { cat (tamanos), it (cheddar), k (tamaño) }: más grande, más papas y la caja un poco más grande
    set({ cat, it, k }, animate) {
      const s = Math.max(0, cat.tamanos.findIndex((t) => t.id === k)), n = COUNTS[Math.min(s, COUNTS.length - 1)];
      const list = [['caja', cartonPiece]];
      for (let i = 0; i < n; i++) list.push([`papa${i}`, fry(i, 0.25 + i * 0.03)]);
      if (it.cheddar) list.push(['cheddar', cheddarPiece]);
      pieces.set(list, animate);
      const to = SCALES[Math.min(s, SCALES.length - 1)];
      sizeTl?.kill();
      if (animate && size >= 0 && s !== size) sizeTl = gsap.to(box.scale, { x: to, y: to, z: to, duration: 0.6, ease: 'back.out(2)' });
      else box.scale.setScalar(to);
      size = s;
    },
    tick: (dt) => pieces.tick(dt) || Boolean(sizeTl?.isActive()),
    warm(on) {
      carton.visible = cheddar.visible = on;
      if (!on) pieces.redraw();
    },
  };
}
