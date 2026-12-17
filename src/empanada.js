import * as THREE from 'three';
import { createPieces } from './anim.js';
import { noise2, rng, ramp } from './noise.js';

// Empanadas al horno, hechas con código: media luna de masa con brillo de huevo y el repulgue del gusto
// (trenza, pellizco o tenedor). Hasta 12 en dos instancias por malla: cambiar de gusto o de cantidad solo mueve matrices.

const R = 0.62; // radio de la media luna
const H = 0.3; // alto de la masa en el medio
const BACK = 0.32; // cuánto se achica la parte del doblez (atrás)
const MAX = 12;
const HERO_S = 1.5, MANY_S = 0.84; // escala de una sola y de varias
const STAGGER = 0.07;

// Ampollas doradas de la masa: (x, z) en la cara de arriba, radio y alto
const BLISTERS = (() => {
  const r = rng(9);
  return Array.from({ length: 70 }, () => {
    const a = r() * Math.PI * 2, d = R * 0.85 * Math.sqrt(r());
    return { x: d * Math.sin(a), z: d * Math.cos(a), r: 0.016 + r() * 0.026, h: 0.004 + r() * 0.008 };
  });
})();
const blister = (x, z) => {
  let b = 0;
  for (const q of BLISTERS) { const d2 = ((x - q.x) ** 2 + (z - q.z) ** 2) / (q.r * q.r); if (d2 < 1) b = Math.max(b, (q.h * (1 - d2) ** 2) / 0.012); }
  return b; // 0 a 1
};

// Grano de harina: gris claro con motas blancas y algunas más oscuras; multiplica el color (por eso la base no es blanca)
const FLOUR_BASE = 0.86;
// Masa cruda (abajo, valles del repulgue) y tostada con huevo (arriba, crestas): multiplican el tono del gusto
const PALE = new THREE.Color(1.04, 0.98, 0.9), TOAST = new THREE.Color(0.84, 0.6, 0.34), DEEP = new THREE.Color(0.55, 0.32, 0.15);
function flourTexture() {
  const N = 128, cv = Object.assign(document.createElement('canvas'), { width: N, height: N }), x = cv.getContext('2d'), r = rng(4);
  const img = x.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = r(), g = v > 0.94 ? 255 : v < 0.05 ? 190 : 255 * (FLOUR_BASE - 0.04 + r() * 0.08);
    img.data.set([g, g, g, 255], i * 4);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 3);
  return t;
}

// La media luna: una cúpula torneada cuya mitad de atrás se aplasta hacia el doblez. Gris (el color lo pone el tono del gusto)
function bodyGeometry() {
  const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(R * 0.97, 0)];
  for (let i = 0; i <= 30; i++) {
    const a = (Math.PI / 2) * (1 - i / 30);
    prof.push(new THREE.Vector2(R * Math.sin(a), 0.02 + H * Math.cos(a) ** 0.75));
  }
  const g = new THREE.LatheGeometry(prof, 128);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const puff = 1 + 0.06 * (noise2(x * 5 + 3, z * 5) - 0.5), up = ramp(0.08, 0.2, y), b = blister(x, z) * up;
    pos.setXYZ(i, x, y * puff + b * 0.012, (z < 0 ? z * BACK : z) - (R * (1 - BACK)) / 2);
    // horneado: más tostado arriba y en manchas, más claro abajo; las ampollas doradas con el borde más tostado
    const top = y / (H + 0.02), blotch = Math.max(0, noise2(x * 7, z * 7 + 5) - 0.45) * 2;
    // dorado: el tostado tiñe (no solo oscurece) y crece hacia arriba, en las manchas y en el borde de las ampollas
    const toast = Math.min(1, 0.3 + 0.7 * top ** 1.2 + 0.6 * blotch * top - 0.25 * ramp(0.3, 1, b) + 0.35 * ramp(0.02, 0.25, b) * (1 - ramp(0.3, 1, b)));
    const burnt = Math.min(1, 1.3 * blotch * top ** 0.8 + 0.25 * ramp(0.7, 1, top) * noise2(x * 13, z * 13));
    c.copy(PALE).lerp(TOAST, toast).lerp(DEEP, burnt * 0.75).multiplyScalar(1 / FLOUR_BASE);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// El repulgue: un cordón continuo a lo largo del borde curvo (adelante), con la sección que cambia según el estilo.
// shape(t, a) da el radio relativo en el punto t (0 a 1 a lo largo) y el ángulo a de la sección (0 = hacia afuera).
const ARC = 0.46 * Math.PI; // de un costado al otro, sin llegar al doblez
function rimGeometry({ shape, r0, w, h, y, out }) {
  const SEG = 260, RAD = 14, pos = [], col = [], idx = [], c = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3(), cc = new THREE.Color();
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, phi = -ARC + 2 * ARC * t, r = R * out, taper = Math.min(1, t / 0.05, (1 - t) / 0.05) ** 0.5;
    c.set(r * Math.sin(phi), y, r * Math.cos(phi) - (R * (1 - BACK)) / 2);
    N.set(Math.sin(phi), 0, Math.cos(phi)); // hacia afuera
    T.set(Math.cos(phi), 0, -Math.sin(phi));
    B.set(0, 1, 0);
    for (let k = 0; k <= RAD; k++) {
      const a = (k / RAD) * Math.PI * 2, f = shape(t, a) * r0 * taper;
      const [dn, db, dt] = [Math.cos(a) * f * w, Math.sin(a) * f * h, 0];
      pos.push(c.x + N.x * dn + B.x * db + T.x * dt, c.y + N.y * dn + Math.max(-y, B.y * db), c.z + N.z * dn + B.z * db + T.z * dt);
      // las crestas del repulgue (más salidas) y lo de arriba se tuestan más que los valles y lo de abajo
      const crest = ramp(0.75, 1.3, f / (r0 * Math.max(taper, 0.01))) * Math.max(0, Math.sin(a + 0.6));
      cc.copy(PALE).lerp(TOAST, Math.min(1, 0.4 + 0.3 * Math.max(0, Math.sin(a)) + 0.3 * crest)).lerp(DEEP, 0.7 * crest ** 1.5);
      col.push(cc.r, cc.g, cc.b);
    }
  }
  for (let i = 0; i < SEG; i++) for (let k = 0; k < RAD; k++) {
    const a = i * (RAD + 1) + k, b = a + RAD + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(Math.round(SEG / 2) * (RAD + 1) + Math.round(RAD / 4)) < 0) { // la parte de arriba mira arriba
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
    g.computeVertexNormals();
  }
  return g;
}
const RIMS = {
  // cordón trenzado: dos hebras que se enroscan (el bulto gira alrededor de la sección a lo largo)
  trenza: { r0: 0.04, w: 1.15, h: 1, y: 0.04, out: 1, shape: (t, a) => 1 + 0.38 * Math.sin(t * 2 * Math.PI * 24 + 2 * a) },
  // pliegues pellizcados: ondas que se abren hacia afuera, con la cresta más alta
  pellizco: { r0: 0.045, w: 1.35, h: 1.1, y: 0.035, out: 0.98, shape: (t, a) => 0.7 + 0.45 * Math.abs(Math.sin(t * Math.PI * 15)) ** 0.7 * (0.6 + 0.4 * Math.cos(a)) },
  // borde aplastado con las marcas del tenedor: banda chata con surcos finos
  tenedor: { r0: 0.04, w: 1.5, h: 0.45, y: 0.022, out: 0.97, shape: (t) => 1 - 0.35 * Math.exp(-(((t * 34) % 1 - 0.5) ** 2) / 0.006) },
};

// La marca del gusto ('CC', 'JyQ'...): letras de masa en relieve sobre la cúpula, como las marcan en la pizzería.
// Una grilla que copia la superficie del cuerpo (mismo perfil, inflado y ampollas) y sube donde está la letra;
// el borde lo recorta alphaTest con la misma máscara, así las letras quedan redondeadas y sin escalones.
const MARK_W = 0.84, MARK_D = 0.38, MARK_Z = 0.2; // ancho y fondo del parche; centro hacia adelante (z sin aplastar)
function markMask(text) {
  const W = 512, Hh = 232, cv = Object.assign(document.createElement('canvas'), { width: W, height: Hh }), x = cv.getContext('2d');
  let px = 200;
  x.letterSpacing = '14px'; // que las letras no se peguen
  x.font = `italic 700 ${px}px Georgia, 'Times New Roman', serif`;
  px = Math.min(px, (px * 460) / x.measureText(text).width);
  x.font = `italic 700 ${px}px Georgia, 'Times New Roman', serif`;
  Object.assign(x, { textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', lineWidth: px * 0.09, fillStyle: '#fff', strokeStyle: '#fff' });
  x.filter = 'blur(3px)'; // tiras de masa: bordes redondos
  x.fillText(text, W / 2, Hh / 2 + px * 0.04);
  x.strokeText(text, W / 2, Hh / 2 + px * 0.04);
  return { cv, data: x.getImageData(0, 0, W, Hh).data, W, H: Hh };
}
function markGeometry(text) {
  const m = markMask(text), NX = 120, NZ = 56, pos = [], uv = [], col = [], idx = [], c = new THREE.Color();
  const at = (u, v) => m.data[(Math.min(m.H - 1, Math.floor(v * m.H)) * m.W + Math.min(m.W - 1, Math.floor(u * m.W))) * 4 + 3] / 255;
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const u = i / NX, v = j / NZ, x = (u - 0.5) * MARK_W, z = MARK_Z + (v - 0.5) * MARK_D; // v = 0: arriba de la letra, hacia el doblez
    const d = Math.min(1, Math.hypot(x, z) / R), y = 0.02 + H * Math.sqrt(1 - d * d) ** 0.75; // el perfil del cuerpo
    const puff = 1 + 0.06 * (noise2(x * 5 + 3, z * 5) - 0.5), k = at(u, v);
    pos.push(x, y * puff + blister(x, z) * ramp(0.08, 0.2, y) * 0.012 + 0.003 + 0.022 * Math.sqrt(k), (z < 0 ? z * BACK : z) - (R * (1 - BACK)) / 2);
    uv.push(u, 1 - v);
    // la tira se tuesta más arriba que en los costados
    c.copy(TOAST).lerp(DEEP, 0.15 + 0.7 * k * k).multiplyScalar(1 / FLOUR_BASE);
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i, b = a + NX + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const alpha = new THREE.CanvasTexture(m.cv);
  return { geometry: g, alpha };
}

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

export async function build({ mat, phys, ao, step }) {
  const group = new THREE.Group();
  // pintada con huevo: brillo de barniz (clearcoat) sobre la masa mate con grano de harina
  const egg = { roughness: 0.55, clearcoat: 0.75, clearcoatRoughness: 0.32 };
  const body = new THREE.InstancedMesh(bodyGeometry(), phys({ vertexColors: true, map: flourTexture(), ...egg }), MAX);
  await step();
  const rims = {};
  for (const [k, d] of Object.entries(RIMS)) {
    rims[k] = new THREE.InstancedMesh(rimGeometry(d), phys({ ...egg, roughness: 0.5, vertexColors: true }), MAX);
    await step();
  }
  // las marcas se hacen la primera vez que aparece cada una
  const marks = {};
  const markOf = (text) => {
    if (!text) return null;
    if (!marks[text]) {
      const { geometry, alpha } = markGeometry(text);
      const m = new THREE.InstancedMesh(geometry, phys({ ...egg, roughness: 0.5, vertexColors: true, alphaMap: alpha, alphaTest: 0.5 }), MAX);
      for (let i = 0; i < MAX; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, white); }
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.receiveShadow = true;
      m.frustumCulled = false;
      group.add((marks[text] = m));
    }
    return marks[text];
  };
  const shade = ao(1.7, 1.7);
  group.add(shade);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), white = new THREE.Color(1, 1, 1);
  for (const m of [body, ...Object.values(rims)]) {
    for (let i = 0; i < MAX; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, white); } // instanceColor desde el principio: el shader ya lo trae
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
  }
  markOf('·'); // compila el material de las marcas junto con el resto (todas usan el mismo programa)

  const SLOTS = slots(), jitter = rng(5), JIT = SLOTS.map(() => [(jitter() - 0.5) * 0.3, 0.95 + jitter() * 0.1]);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color(), rimTint = new THREE.Color();
  // Una empanada en el lugar i: cuerpo y repulgue se mueven juntos y toman el tono del gusto
  const piece = (i, hero, style, tono, marca, delay) => {
    const sl = hero ? { x: 0, y: 0, z: 0.05, yaw: -0.35 } : SLOTS[i], s = (hero ? HERO_S : MANY_S) * JIT[i][1];
    q.setFromAxisAngle(up, sl.yaw + JIT[i][0]);
    const quat = q.clone(), rim = rims[style], mark = markOf(marca), parts = mark ? [body, rim, mark] : [body, rim];
    return {
      delay,
      draw(lift, sx, sy, k) {
        p.set(sl.x, sl.y + lift, sl.z);
        sc.set(s * sx * k, s * sy * k, s * sx * k);
        m4.compose(p, quat, sc);
        tint.set(tono);
        rimTint.copy(tint);
        body.setMatrixAt(i, m4);
        body.setColorAt(i, tint);
        rim.setMatrixAt(i, m4);
        rim.setColorAt(i, rimTint);
        if (mark) { mark.setMatrixAt(i, m4); mark.setColorAt(i, rimTint); }
        for (const m of parts) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
      },
    };
  };

  const pieces = createPieces();
  return {
    group,
    // order: { it (repulgue, tono, marca), k ('u' o 'd'), qty }: la docena son 12, sueltas una por unidad
    set({ it, k, qty }, animate) {
      const n = k === 'd' ? MAX : Math.min(qty, MAX), hero = n === 1;
      shade.scale.setScalar(hero ? 0.9 : 1.6);
      pieces.set(Array.from({ length: n }, (_, i) => [`${it.repulgue}${it.tono}${it.marca}${hero}${i}`, piece(i, hero, it.repulgue, it.tono, it.marca, i * STAGGER)]), animate);
    },
    tick: (dt) => pieces.tick(dt),
  };
}
