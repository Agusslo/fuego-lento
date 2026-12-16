import * as THREE from 'three';
import gsap from 'gsap';
import config from './config.js';
import { createPieces } from './anim.js';
import { noise2, rng, ramp } from './noise.js';

// Papas fritas hechas con código: caja de cartón a rayas con el logo del local, bastones de sección cuadrada que caen
// de a uno (más cuanto más grande el tamaño), sal que cae encima y, si llevan, cheddar que se vuelca sobre las papas
// y chorrea por los costados de la caja.

const BOX_H = 0.85, BOX_B = 0.4, BOX_T = 0.54; // alto y medio lado abajo y arriba
const RIM = 0.07, DIP = 0.1; // borde blanco de arriba; cuánto baja el borde de adelante y atrás (la boca de la caja)
const MAX_FRIES = 34;
const COUNTS = [16, 24, 34]; // por tamaño, de chico a grande
const SCALES = [0.74, 0.82, 0.9]; // la caja es alta: así entra en el cuadro de la cámara
const FRY_L = 0.66, FRY_W = 0.034, SHAPES = 3; // largo y medio ancho de una papa; formas distintas de papa
const GRAINS = 120; // granos de sal
const STRANDS = 5, CHEESE_R = 0.046, GROW = 0.85; // hilos de cheddar, su grosor y cuánto tarda en volcarse
const RED = new THREE.Color('#c8321f'), WHITE = new THREE.Color('#f4ead8');

const halfW = (y) => BOX_B + ((BOX_T - BOX_B) * y) / BOX_H; // medio lado de la caja a la altura y
// alto del borde de arriba: en las caras de adelante y atrás (z) baja en curva hacia el medio
const topAt = (front, along) => (front ? BOX_H - DIP * (1 - along * along) : BOX_H);

// Caja: un torno llevado a planta cuadrada, abierto arriba, con la boca curva adelante y atrás.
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
    const top = topAt(front, along[i]), ny = y > BOX_H - 1e-4 ? top : top - RIM, w = halfW(ny);
    pos.setXYZ(i, (x / m) * w, ny, (z / m) * w);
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

// Tubo de cheddar sobre una curva: el grosor cambia a lo largo (cremoso, irregular), aplastado donde está acostado y
// con una gota más gorda al final si chorrea. Índices en orden a lo largo: drawRange lo hace crecer.
const SEGS = 64, RADIAL = 8;
function cheeseTube(curve, drip, seed) {
  const frames = curve.computeFrenetFrames(SEGS, false), pos = [], nor = [], idx = [], radii = [], tips = [];
  const p = new THREE.Vector3(), n = new THREE.Vector3(), tan = new THREE.Vector3();
  for (let i = 0; i <= SEGS; i++) {
    const t = i / SEGS, end = drip ? 1 + 0.9 * ramp(0.86, 1, t) ** 2 : Math.min(1, (1 - t) / 0.1 + 0.35);
    const rad = CHEESE_R * (0.78 + 0.5 * noise2(t * 7 + seed, seed * 3)) * Math.min(1, t / 0.08 + 0.3) * end;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tan);
    const flat = 1 - 0.45 * (1 - Math.abs(tan.y)); // acostado sobre las papas: más chato
    radii.push(rad);
    tips.push(p.clone());
    for (let k = 0; k <= RADIAL; k++) {
      const a = (k / RADIAL) * Math.PI * 2;
      n.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(p.x + n.x * rad, p.y + n.y * rad * flat, p.z + n.z * rad);
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < SEGS; i++) for (let k = 0; k < RADIAL; k++) {
    const a = i * (RADIAL + 1) + k, b = a + RADIAL + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return { geo: g, radii, tips };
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
  const FRIES = Array.from({ length: MAX_FRIES }, (_, i) => {
    const a = r() * Math.PI * 2, rad = 0.34 * Math.sqrt(r()), mesh = fries[i % SHAPES], slot = Math.floor(i / SHAPES);
    mesh.setMatrixAt(slot, ZERO);
    mesh.setColorAt(slot, c.copy(GOLD).lerp(DEEP, r() * 0.6));
    return {
      i, mesh, slot, len: 0.78 + r() * 0.32,
      x: rad * Math.cos(a), z: rad * Math.sin(a), y: 0.58 + r() * 0.24,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.8, r() * Math.PI, (r() - 0.5) * 0.8)),
    };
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

  // Cheddar: por tamaño, hilos que recorren la parte de arriba de las papas (apoyados con un rayo hacia abajo sobre
  // cada papa ya acomodada) y dos que pasan por el borde y chorrean por la caja, del lado de la cámara
  const cheeseMat = phys({ color: '#ffad1f', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25, sheen: 0.4, sheenRoughness: 0.5, sheenColor: '#ffd27a', emissive: '#ff8a00', emissiveIntensity: 0.1 });
  const cheese = new THREE.Group(), capGeo = new THREE.SphereGeometry(1, 12, 8);
  box.add(cheese);
  const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const pours = [];
  for (const [s, n] of COUNTS.entries()) {
    const solids = FRIES.slice(0, n).map((f) => {
      const mm = new THREE.Mesh(shapes[f.i % SHAPES]);
      restOf(f, mm.matrixWorld);
      return mm;
    });
    const topY = (x, z) => { ray.set(o.set(x, 3, z), DOWN); return ray.intersectObjects(solids, false)[0]?.point.y ?? NaN; };
    const rr = rng(77 + s), set = new THREE.Group();
    const strands = [];
    for (let j = 0; j < STRANDS; j++) {
      let a = rr() * Math.PI * 2, x = (rr() - 0.5) * 0.24, z = (rr() - 0.5) * 0.24;
      const pts = [];
      for (let i = 0; i < 11; i++) {
        pts.push(new THREE.Vector3(x, topY(x, z), z));
        a += (rr() - 0.5) * 1.3;
        x += Math.cos(a) * 0.06; z += Math.sin(a) * 0.06;
        if (Math.abs(x) > 0.32 || Math.abs(z) > 0.32) { a += Math.PI * 0.8; x = Math.max(-0.32, Math.min(0.32, x)); z = Math.max(-0.32, Math.min(0.32, z)); }
      }
      // huecos entre papas: el queso hace puente (no se mete en las rendijas) y queda apoyado arriba
      const hit = pts.map((q, i) => [q, i]).filter(([q]) => !Number.isNaN(q.y));
      pts.forEach((q, i) => { if (Number.isNaN(q.y)) q.y = hit.length ? hit.reduce((b, w) => (Math.abs(w[1] - i) < Math.abs(b[1] - i) ? w : b))[0].y : BOX_H; });
      // tampoco sube por la punta de una papa parada: la capa queda pareja, a lo sumo un poco arriba del borde
      pts.forEach((q) => { q.y = Math.min(q.y, BOX_H + 0.2); });
      for (let pass = 0; pass < 3; pass++) for (let i = 1; i < pts.length - 1; i++) pts[i].y = Math.min(pts[i].y, (pts[i - 1].y + pts[i + 1].y) / 2 + 0.025);
      for (let pass = 0; pass < 2; pass++) for (let i = 1; i < pts.length - 1; i++) pts[i].y = Math.max(pts[i].y, (pts[i - 1].y + pts[i + 1].y) / 2);
      pts.forEach((q) => { q.y += CHEESE_R * 0.6; });
      const drip = j < 2;
      if (drip) { // pasa por el borde de la cara +z (j=0) o +x (j=1) y cuelga
        const last = pts.at(-1), along = Math.max(-0.5, Math.min(0.5, (j ? last.z : last.x) / BOX_T)) * BOX_T;
        const yr = topAt(j === 0, along / BOX_T) + 0.03, len = 0.14 + rr() * 0.12;
        const at = (y, out, side) => (j === 0 ? new THREE.Vector3(along + side, y, out) : new THREE.Vector3(out, y, along + side));
        pts.push(at((last.y + yr) / 2 + 0.03, (halfW(yr) + (j ? last.x : last.z)) / 2, 0));
        pts.push(at(yr, halfW(yr) + 0.03, 0));
        pts.push(at(yr - len * 0.5, halfW(yr - len * 0.5) + 0.03, 0.01));
        pts.push(at(yr - len, halfW(yr - len) + 0.032, -0.005));
      }
      const { geo, radii, tips } = cheeseTube(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), drip, 5 + j + s * 9);
      const mesh = new THREE.Mesh(geo, cheeseMat), cap = new THREE.Mesh(capGeo, cheeseMat);
      mesh.castShadow = mesh.receiveShadow = cap.castShadow = true;
      mesh.frustumCulled = cap.frustumCulled = false;
      set.add(mesh, cap);
      strands.push({ mesh, cap, radii, tips });
      await step(); // un hilo por tarea: los rayos son lo más pesado del armado
    }
    set.visible = false;
    cheese.add(set);
    pours.push({ set, strands });
  }

  // g de 0 a 1: cada hilo crece a lo largo (un poco después del anterior) y la gota de la punta lo cierra
  const pourTo = (pour, g) => pour.strands.forEach((st, j) => {
    const u = Math.max(0, Math.min(1, g * (1 + 0.12 * STRANDS) - j * 0.12)), i = Math.round(u * SEGS);
    st.mesh.geometry.setDrawRange(0, i * RADIAL * 6);
    st.mesh.visible = st.cap.visible = i > 0;
    st.cap.position.copy(st.tips[i]);
    st.cap.scale.setScalar(st.radii[i] * 1.02);
  });
  const cheddarPiece = (s, delay) => ({
    delay,
    draw(lift, sx, sy, k, age) {
      const on = k > 0 && age >= 0;
      pours.forEach((q, i) => { q.set.visible = on && i === s; });
      if (on) pourTo(pours[s], Math.min(k, age / GROW)); // al irse se recoge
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

  const pieces = createPieces(), cartonPiece = solid(carton, 0, 0);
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
      if (it.cheddar) list.push([`cheddar${n}`, cheddarPiece(s, after + 0.3)]);
      pieces.set(list, animate);
      const to = SCALES[s];
      sizeTl?.kill();
      if (animate && size >= 0 && s !== size) sizeTl = gsap.to(box.scale, { x: to, y: to, z: to, duration: 0.6, ease: 'back.out(2)' });
      else box.scale.setScalar(to);
      size = s;
    },
    tick: (dt) => pieces.tick(dt) || Boolean(sizeTl?.isActive()),
    warm(on) {
      carton.visible = on;
      pours.forEach((q, i) => { q.set.visible = on && i === 0; });
      if (on) pourTo(pours[0], 1);
      else pieces.redraw();
    },
  };
}
