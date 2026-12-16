import * as THREE from 'three';
import { createPieces } from './anim.js';
import { noise2, rng, ramp } from './noise.js';

// Pancho hecho con código: pan de viena de una pieza abierto arriba (con la miga a la vista), la salchicha con
// brillo y marcas de plancha que cae adentro, los aderezos como cintas en zigzag con relieve (se dibujan de punta a
// punta) y papas pay finitas que llueven encima. Todo se arma una vez; cambiar solo mueve.

const BUN_L = 1.5, SLIT_W = 0.125, SLIT_Y = 0.1; // largo del pan (sin las puntas), medio ancho y fondo del corte
const SAUSAGE_R = 0.115, SAUSAGE_Y = SLIT_Y + 0.115, SAUSAGE_L = 1.5;
const MAX_SAUCES = 4, PAY = 70;
const CRUST = new THREE.Color('#c98a3f'), TOAST = new THREE.Color('#9c5a22'), CRUMB = new THREE.Color('#f1d9a6'), PORE = new THREE.Color('#d2b27a');

// Pan: la sección (de costado, en z-y) es un pan de dos lomos con el corte en U en el medio; se extruye a lo largo
// y el bisel redondea las puntas. La miga (clara, con poros) es lo que queda adentro del corte.
function bunGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.16, 0, 0.27, 0.03, 0.27, 0.15);
  s.bezierCurveTo(0.27, 0.32, 0.2, 0.37, 0.16, 0.36);
  s.bezierCurveTo(0.13, 0.355, SLIT_W + 0.005, 0.33, SLIT_W, 0.3);
  s.lineTo(SLIT_W - 0.005, SLIT_Y + 0.05);
  s.bezierCurveTo(SLIT_W - 0.01, SLIT_Y - 0.01, -SLIT_W + 0.01, SLIT_Y - 0.01, -SLIT_W + 0.005, SLIT_Y + 0.05);
  s.lineTo(-SLIT_W, 0.3);
  s.bezierCurveTo(-SLIT_W - 0.005, 0.33, -0.13, 0.355, -0.16, 0.36);
  s.bezierCurveTo(-0.2, 0.37, -0.27, 0.32, -0.27, 0.15);
  s.bezierCurveTo(-0.27, 0.03, -0.16, 0, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: BUN_L, curveSegments: 14, steps: 24, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.02, bevelSegments: 6 });
  g.translate(0, 0, -BUN_L / 2);
  g.rotateY(Math.PI / 2); // la sección queda en z-y y el largo en x
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), END = 0.3;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // puntas redondeadas: la sección se achica hacia los extremos y el lomo se infla un poco en el medio
    const e = Math.max(0, Math.abs(x) - (BUN_L / 2 - END)) / (END + 0.12), f = Math.sqrt(Math.max(0.2, 1 - e * e)), puff = 1 + 0.06 * (1 - (x / (BUN_L / 2)) ** 2);
    y *= f * puff; z *= 0.6 + 0.4 * f;
    x += Math.sign(x) * 0.02 * noise2(y * 9, z * 9);
    pos.setXYZ(i, x, y, z);
    const inSlit = Math.abs(z) < SLIT_W + 0.012 && y > SLIT_Y - 0.03 && Math.abs(x) < BUN_L / 2 + 0.06 ? 1 : 0;
    const pore = ramp(0.62, 0.75, noise2(x * 40, y * 40 + z * 40));
    c.copy(CRUST).lerp(TOAST, ramp(0.18, 0.37, y) * 0.75 * (0.8 + 0.4 * noise2(x * 6, z * 6)));
    if (inSlit) c.copy(CRUMB).lerp(PORE, pore * 0.8);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Salchicha: cápsula con color que varía y marcas de plancha en diagonal (más oscuras arriba, donde tocó la plancha)
function sausageGeometry() {
  const g = new THREE.CapsuleGeometry(SAUSAGE_R, SAUSAGE_L, 8, 20, 60).rotateZ(Math.PI / 2);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const base = new THREE.Color('#b0502c'), dark = new THREE.Color('#5a2010'), light = new THREE.Color('#c8693a');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const mark = Math.exp(-((((x * 5.5 + z * 3) % 1 + 1) % 1 - 0.5) ** 2) / 0.006) * ramp(0.2, 0.9, y / SAUSAGE_R) * (Math.abs(x) < SAUSAGE_L / 2 ? 1 : 0);
    c.copy(base).lerp(light, noise2(x * 4, z * 9) * 0.5).lerp(dark, mark * 0.85);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Cinta de aderezo j: zigzag de punta a punta (cada uno con su paso para que no se pisen), chata y con relieve.
// Índices en orden a lo largo: drawRange la dibuja como si saliera del pomo.
const SEGS = 220, RADIAL = 8;
function sauceGeometry(j) {
  const pts = [], tri = (u) => 2 * Math.abs(2 * (u - Math.floor(u + 0.5))) - 1; // onda triangular de -1 a 1
  for (let i = 0; i <= 40; i++) {
    const x = -0.72 + (1.44 * i) / 40;
    pts.push(new THREE.Vector3(x, SAUSAGE_Y + SAUSAGE_R + 0.006 + 0.01 * j, 0.08 * tri(x * (1.7 + j * 0.35) + j * 0.3)));
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const pos = [], idx = [], p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= SEGS; i++) {
    const u = i / SEGS, w = 0.024 * (0.85 + 0.3 * noise2(u * 30 + j * 7, j)), h = 0.012 * (0.8 + 0.4 * noise2(u * 45, j + 3)) * Math.min(1, u / 0.02 + 0.2, (1 - u) / 0.02 + 0.2);
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t);
    side.crossVectors(UP, t).normalize();
    for (let k = 0; k <= RADIAL; k++) {
      const a = (k / RADIAL) * Math.PI * 2;
      pos.push(p.x + side.x * Math.cos(a) * w, p.y + Math.max(-0.004, Math.sin(a) * h), p.z + side.z * Math.cos(a) * w);
    }
  }
  for (let i = 0; i < SEGS; i++) for (let k = 0; k < RADIAL; k++) {
    const a = i * (RADIAL + 1) + k, b = a + RADIAL + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(Math.round(SEGS / 2) * (RADIAL + 1) + RADIAL / 4) < 0) { // la cara de arriba mira arriba
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
    g.computeVertexNormals();
  }
  return g;
}

export async function build({ mat, phys, ao, step }) {
  const group = new THREE.Group(), pancho = new THREE.Group();
  pancho.rotation.y = -0.35; // en diagonal se lee mejor el largo
  pancho.scale.setScalar(1.35);
  group.add(pancho);
  const shade = ao(2.3, 0.9);
  pancho.add(shade);
  const bun = new THREE.Mesh(bunGeometry(), mat({ vertexColors: true, roughness: 0.78 }));
  await step();
  const sausage = new THREE.Mesh(sausageGeometry(), phys({ vertexColors: true, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.28 }));
  await step();
  const sauces = [], sauceMat = () => phys({ color: '#ffffff', roughness: 0.32, clearcoat: 0.35 });
  for (let j = 0; j < MAX_SAUCES; j++) { sauces.push(new THREE.Mesh(sauceGeometry(j), sauceMat())); await step(); }
  const pay = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 0.007, 1), mat({ roughness: 0.45 }), PAY);
  pay.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pay.frustumCulled = false;
  for (const m of [bun, sausage, ...sauces, pay]) { m.castShadow = m.receiveShadow = true; m.visible = m === pay; pancho.add(m); }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color(), GOLD = new THREE.Color('#efc45a'), DEEP = new THREE.Color('#c98d2e');

  // Las papas pay: palitos finitos de largo y tono distinto, siempre en el mismo lugar (encima de la salchicha y del pan)
  const r = rng(21), PAYS = Array.from({ length: PAY }, (_, i) => {
    pay.setMatrixAt(i, ZERO);
    pay.setColorAt(i, c.copy(GOLD).lerp(DEEP, r() * 0.7));
    return {
      x: (r() * 2 - 1) * 0.64, z: (r() * 2 - 1) * 0.2, y: SAUSAGE_Y + SAUSAGE_R + 0.025 + r() * 0.035, len: 0.07 + r() * 0.07,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.4, r() * Math.PI, (r() - 0.5) * 0.4)),
    };
  });

  // Piezas: pan, salchicha, una cinta por aderezo (se dibuja de punta a punta) y cada papa pay
  const solid = (mesh, y, delay) => (largo) => ({
    delay,
    draw(lift, sx, sy, k) {
      mesh.visible = k > 0;
      mesh.position.y = y + lift;
      mesh.scale.set(largo * sx * k, sy * k, sx * k);
    },
  });
  const sauce = (j, largo, delay) => {
    const m = sauces[j], n = m.geometry.index.count;
    return {
      delay,
      draw(lift, sx, sy, k, age) {
        m.visible = k > 0;
        m.scale.set(largo, k, 1); // al irse se hunde en la salchicha
        m.geometry.setDrawRange(0, Math.ceil((Math.min(1, age / 0.3) * n) / 6) * 6);
      },
    };
  };
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const payPiece = (i, largo, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      const d = PAYS[i];
      p.set(d.x * largo, d.y + lift, d.z);
      pay.setMatrixAt(i, m4.compose(p, d.q, sc.set(sx * k, sy * k, d.len * sx * k)));
      pay.instanceMatrix.needsUpdate = true;
    },
  });

  const pieces = createPieces(), bunPiece = solid(bun, 0, 0), sausagePiece = solid(sausage, SAUSAGE_Y, 0.16);
  return {
    group,
    // order: { cat, it (largo), aderezos, extras }: papas pay si algún extra trae esa capa
    set({ cat, it, aderezos, extras }, animate) {
      const largo = it.largo ?? 1, list = [[`pan${largo}`, bunPiece(largo)], [`salchicha${largo}`, sausagePiece(largo)]];
      shade.scale.set(largo, 1, 1);
      aderezos.forEach((a, n) => {
        const j = Math.min(MAX_SAUCES - 1, cat.aderezos.indexOf(a));
        sauces[j].material.color.set(a.color); // solo el color: el material es el mismo
        list.push([`ad${j}${largo}`, sauce(j, largo, 0.5 + n * 0.18)]);
      });
      if (extras.some((e) => e.capas?.includes('papaspay'))) for (let i = 0; i < PAY; i++) list.push([`pay${i}${largo}`, payPiece(i, largo, 0.9 + i * 0.008)]);
      pieces.set(list, animate);
    },
    tick: (dt) => pieces.tick(dt),
    warm(on) {
      for (const m of [bun, sausage, ...sauces]) m.visible = on;
      if (!on) pieces.redraw();
    },
  };
}
