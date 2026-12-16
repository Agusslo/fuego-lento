import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPieces } from './anim.js';
import { rng } from './noise.js';

// Pancho hecho con código: pan de viena abierto, la salchicha que cae adentro, los aderezos que se dibujan en
// zigzag (una línea de color por aderezo) y papas pay que llueven encima. Todo se arma una vez; cambiar solo mueve.

const BUN_R = 0.24, BUN_L = 1.25, SLIT = 0.15; // radio y largo de cada mitad del pan, separación del corte
const SAUSAGE_R = 0.12, SAUSAGE_Y = 0.3;
const MAX_SAUCES = 4, PAY = 40;
const CRUST = new THREE.Color('#c98a3f'), TOAST = new THREE.Color('#9c5a22'), CRUMB = new THREE.Color('#f1d9a6');

// Las dos mitades del pan: cápsulas acostadas, tostadas arriba y con la miga a la vista del lado del corte
function bunGeometry() {
  const halves = [-1, 1].map((side) => {
    const g = new THREE.CapsuleGeometry(BUN_R, BUN_L, 6, 18).rotateZ(Math.PI / 2).scale(1, 0.78, 1);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / (BUN_R * 0.78), inner = Math.max(0, -pos.getZ(i) * side / BUN_R); // 0 afuera, 1 en el corte
      c.copy(CRUST).lerp(TOAST, Math.max(0, y) ** 2 * 0.7).lerp(CRUMB, Math.min(1, inner * 1.6) * (y > -0.2 ? 1 : 0));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g.translate(0, BUN_R * 0.78, side * SLIT);
  });
  return mergeGeometries(halves);
}

// Línea de aderezo j: zigzag sobre la salchicha, cada uno con su frecuencia para que no se pisen
function sauceGeometry(j) {
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const x = -0.72 + (1.44 * i) / 60;
    pts.push(new THREE.Vector3(x, SAUSAGE_Y + SAUSAGE_R + 0.01 + 0.012 * j, 0.075 * Math.sin(x * (8 + j * 1.7) + j * 1.9)));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, 0.022, 6);
}

export async function build({ mat, step }) {
  const group = new THREE.Group(), pancho = new THREE.Group();
  pancho.rotation.y = -0.35; // en diagonal se lee mejor el largo
  pancho.scale.setScalar(1.35);
  group.add(pancho);
  const bun = new THREE.Mesh(bunGeometry(), mat({ vertexColors: true, roughness: 0.72 }));
  const sausage = new THREE.Mesh(new THREE.CapsuleGeometry(SAUSAGE_R, 1.5, 6, 16).rotateZ(Math.PI / 2), mat({ color: '#a8472a', roughness: 0.32 }));
  await step();
  const sauces = Array.from({ length: MAX_SAUCES }, (_, j) => new THREE.Mesh(sauceGeometry(j), mat({ color: '#ffffff', roughness: 0.3 })));
  await step();
  const pay = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, 0.014, 0.11), mat({ color: '#ecc055', roughness: 0.5 }), PAY);
  pay.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pay.frustumCulled = false;
  for (const m of [bun, sausage, ...sauces, pay]) { m.castShadow = m.receiveShadow = true; m.visible = m === pay; pancho.add(m); }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < PAY; i++) pay.setMatrixAt(i, ZERO);

  // Las papas pay: siempre en el mismo lugar (encima de la salchicha y del pan)
  const r = rng(21), PAYS = Array.from({ length: PAY }, () => ({
    x: (r() * 2 - 1) * 0.62, z: (r() * 2 - 1) * 0.2, y: SAUSAGE_Y + SAUSAGE_R + 0.03 + r() * 0.04,
    q: new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * Math.PI, (r() - 0.5) * 0.5)),
  }));

  // Piezas: pan, salchicha, una línea por aderezo (se dibuja de punta a punta) y cada papa pay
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
        m.geometry.setDrawRange(0, Math.ceil((Math.min(1, age / 0.5) * n) / 6) * 6);
      },
    };
  };
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const payPiece = (i, largo, delay) => ({
    delay,
    draw(lift, sx, sy, k) {
      const d = PAYS[i];
      p.set(d.x * largo, d.y + lift, d.z);
      pay.setMatrixAt(i, m4.compose(p, d.q, sc.set(sx * k, sy * k, sx * k)));
      pay.instanceMatrix.needsUpdate = true;
    },
  });

  const pieces = createPieces(), bunPiece = solid(bun, 0, 0), sausagePiece = solid(sausage, SAUSAGE_Y, 0.16);
  return {
    group,
    // order: { cat, it (largo), aderezos, extras }: papas pay si algún extra trae esa capa
    set({ cat, it, aderezos, extras }, animate) {
      const largo = it.largo ?? 1, list = [[`pan${largo}`, bunPiece(largo)], [`salchicha${largo}`, sausagePiece(largo)]];
      aderezos.forEach((a, n) => {
        const j = Math.min(MAX_SAUCES - 1, cat.aderezos.indexOf(a));
        sauces[j].material.color.set(a.color); // solo el color: el material es el mismo
        list.push([`ad${j}${largo}`, sauce(j, largo, 0.5 + n * 0.18)]);
      });
      if (extras.some((e) => e.capas?.includes('papaspay'))) for (let i = 0; i < PAY; i++) list.push([`pay${i}${largo}`, payPiece(i, largo, 0.9 + i * 0.012)]);
      pieces.set(list, animate);
    },
    tick: (dt) => pieces.tick(dt),
    warm(on) {
      for (const m of [bun, sausage, ...sauces]) m.visible = on;
      if (!on) pieces.redraw();
    },
  };
}
