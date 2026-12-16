import * as THREE from 'three';
import gsap from 'gsap';
import { createToppings, sampleHalf } from './toppings.js';
import { noise2, spots, wobble, ramp, rng } from './noise.js';

// La pizza 3D, hecha toda con código (sin modelos ni texturas para bajar): masa con borde irregular, salsa,
// queso derretido y toppings instanciados que caen. Cada mitad tiene su gusto. La pone en escena stage.js.

export const R = 1.5; // radio de la pizza grande
const CHEESE_R = R - 0.27;
const SAUCE_R = R - 0.2;
const HALF_ANGLE = Math.PI; // cada mitad: θ de h·π a (h+1)·π, con (x, z) = (r cos θ, −r sin θ)

// --- Geometrías

// Burbujas: centros al azar con radio y alto; bump(a, b) da cuánto levanta el punto (0 fuera de todas)
function bubbles(n, seed, place) {
  const r = rng(seed), list = Array.from({ length: n }, () => place(r));
  return (a, b, wrap = 0) => {
    let best = 0;
    for (const q of list) {
      let da = a - q.a;
      if (wrap) da -= Math.round(da / wrap) * wrap;
      const d2 = (da * da + (b - q.b) ** 2) / (q.r * q.r);
      if (d2 < 1) best = Math.max(best, q.h * (1 - d2) ** 2);
    }
    return best;
  };
}
// en el borde: (arco, alto) sobre la corteza
const CRUST_BUMP = 0.03;
const crustBubbles = bubbles(70, 21, (r) => ({ a: r() * Math.PI * 2 * R, b: 0.08 + r() * 0.12, r: 0.035 + r() * 0.05, h: CRUST_BUMP * (0.5 + r() * 0.5) }));
// en el queso: (x, z), gratinadas arriba
const CHEESE_BUMP = 0.022;
const cheeseBubbles = bubbles(90, 33, (r) => {
  const a = r() * Math.PI * 2, d = (R - 0.32) * Math.sqrt(r());
  return { a: d * Math.cos(a), b: -d * Math.sin(a), r: 0.04 + r() * 0.07, h: CHEESE_BUMP * (0.45 + r() * 0.55) };
});

// Masa: perfil (radio, alto) girado, con el borde deformado según el ángulo y colores de horno por vértice
function doughGeometry() {
  const prof = [[0, 0], [R * 0.5, 0], [R - 0.07, 0], [R - 0.015, 0.035], [R, 0.085], [R - 0.012, 0.145], [R - 0.05, 0.195], [R - 0.11, 0.21],
    [R - 0.17, 0.17], [R - 0.21, 0.1], [R - 0.26, 0.068], [R * 0.6, 0.06], [R * 0.3, 0.06], [0, 0.06]];
  // el perfil pasa por una curva suave con muchos puntos: borde redondo y manchas de horno sin escalones
  const curve = new THREE.CatmullRomCurve3(prof.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const pts = curve.getPoints(56), SEG = 256;
  const g = new THREE.LatheGeometry(pts.map((v) => new THREE.Vector2(Math.max(0, v.x), v.y)), SEG);
  g.deleteAttribute('uv');
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const golden = new THREE.Color('#cf8536'), deep = new THREE.Color('#94501f'), char = new THREE.Color('#2b170c');
  const flour = new THREE.Color('#dcb47a'), inner = new THREE.Color('#e7bf80'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z), th = Math.atan2(-z, x), rim = Math.max(0, (r - (R - 0.3)) / 0.3);
    const k = 1 + wobble(th, 1) * Math.min(1, r / (R - 0.3)) ** 3;
    x *= k; z *= k;
    y += rim * (0.035 * Math.sin(5 * th + 0.7) + 0.02 * Math.sin(11 * th + 2.3) + 0.012 * noise2(x * 6, z * 6));
    // ampollas de la corteza: empujan para afuera y arriba, con la punta tostada
    const bump = rim > 0.3 && y > 0.05 ? crustBubbles(((th + Math.PI * 2) % (Math.PI * 2)) * R, y, Math.PI * 2 * R) : 0;
    const out = 1 + (bump * 0.8) / Math.max(0.1, Math.hypot(x, z));
    x *= out; z *= out; y += bump * 0.6;
    pos.setXYZ(i, x, y, z);
    // borde dorado con manchas de leña (más en lo alto), base enharinada
    const n = spots(x * 6 + y * 2, z * 6 - y * 2);
    if (y < 0.02) c.copy(flour).lerp(char, 0.55 * ramp(0.62, 0.8, n));
    else if (rim > 0) c.copy(golden).lerp(deep, ramp(0.3, 0.75, noise2(x * 1.7, z * 1.7)) * 0.8).lerp(char, Math.min(1, 0.9 * ramp(0.58, 0.7, n) * Math.min(1, y / 0.12) + 1.6 * bump / CRUST_BUMP * ramp(0.3, 0.8, bump / CRUST_BUMP)));
    else c.copy(inner);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  // costura del giro: la primera y la última columna son los mismos puntos; con la normal promediada no se ve la línea
  const nor = g.attributes.normal, n = pts.length, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j < n; j++) {
    a.fromBufferAttribute(nor, j).add(b.fromBufferAttribute(nor, SEG * n + j)).normalize();
    nor.setXYZ(j, a.x, a.y, a.z);
    nor.setXYZ(SEG * n + j, a.x, a.y, a.z);
  }
  return g;
}

// Disco de media pizza (salsa o queso) con el borde irregular; `top(x, z, r)` da el alto de cada punto
function halfDisc(h, radius, rings, wob, top) {
  const g = new THREE.RingGeometry(0, radius, 160, rings, h * HALF_ANGLE, HALF_ANGLE);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z), k = 1 + wobble(Math.atan2(-z, x), wob) * (r / radius) ** 4;
    x *= k; z *= k;
    pos.setXYZ(i, x, top(x, z, r / radius), z);
  }
  g.computeVertexNormals();
  return g;
}
const cheeseTop = (x, z, u) => 0.088 + 0.024 * noise2(x * 2.6 + 9, z * 2.6) - 0.022 * u ** 6 + cheeseBubbles(x, z) * (1 - u ** 8);
const onCheese = (x, z) => cheeseTop(x, z, Math.hypot(x, z) / CHEESE_R);
function cheeseGeometry(h) {
  const g = halfDisc(h, CHEESE_R, 56, 3.6, cheeseTop); // borde más irregular: asoma la salsa
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const cream = new THREE.Color('#f2cc72'), gold = new THREE.Color('#d48a36'), spot = new THREE.Color('#a3521b'), burnt = new THREE.Color('#7a3a14'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), u = Math.hypot(x, z) / CHEESE_R, b = cheeseBubbles(x, z) / CHEESE_BUMP;
    c.copy(cream).lerp(gold, Math.min(1, 0.45 * ramp(0.45, 0.8, spots(x * 3, z * 3 + 4)) + u ** 5 * 0.7)).lerp(spot, 0.55 * ramp(0.58, 0.78, spots(x * 7, z * 7 + 2)))
      .lerp(spot, 0.8 * ramp(0.15, 0.6, b)).lerp(burnt, 0.7 * ramp(0.65, 0.95, b)); // burbujas gratinadas: tostadas arriba
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// --- Vistas: entera, media o porción. Dos planos de recorte en coordenadas de la pizza (cortan masa, salsa, queso y
// toppings, también en la sombra); `shift` lleva el pedazo que queda al centro para que gire sobre sí mismo
const OFF = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100);
const wedge = (half) => {
  const d = new THREE.Vector3(0, 0, -1); // el pedazo apunta al fondo (θ = π/2, dentro de la mitad 0)
  return [Math.PI / 2 - half, Math.PI / 2 + half].map((th) => {
    const n = new THREE.Vector3(Math.sin(th), 0, Math.cos(th)); // perpendicular al borde (cos θ, 0, −sin θ)
    if (n.dot(d) < 0) n.negate();
    return new THREE.Plane(n, 0);
  });
};
const SLICE = Math.PI / 8;
const VIEW = {
  entera: { planes: [OFF, OFF], shift: 0, zoom: 1 },
  media: { planes: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), OFF], shift: (4 * R) / (3 * Math.PI), zoom: 1.15 },
  porcion: { planes: wedge(SLICE), shift: (2 * R * Math.sin(SLICE)) / (3 * SLICE), zoom: 1.6 },
};

/**
 * Arma la pizza de a pasos (cede el hilo entre geometrías pesadas). Orden: {a, b, size}, b = la otra mitad o null.
 * @param {{mat: (o: object) => THREE.Material, planes: THREE.Plane[], step: () => Promise<void>}} kit
 */
// Hilos de queso que cuelgan del corte (media y porción): bordes en coordenadas de la pizza, con hacia dónde sale el queso
const CUTS = {
  entera: [],
  media: [{ a: [-1.05, 0], b: [1.05, 0], out: [0, 1] }],
  porcion: [-1, 1].map((sg) => {
    const th = Math.PI / 2 + sg * SLICE, dx = Math.cos(th), dz = -Math.sin(th);
    return { a: [dx * 0.25, dz * 0.25], b: [dx * (R - 0.3), dz * (R - 0.3)], out: [sg * Math.sin(th) * -1, sg * Math.cos(th) * -1] };
  }),
};
const STRINGS = 5;

export async function build({ mat, phys, ao, planes, step }) {
  const group = new THREE.Group(), pie = new THREE.Group(); // group: entrada y salida (stage.js); pie: vista y tamaño
  group.add(pie);
  pie.add(ao(R * 2.3, R * 2.3));
  const dough = new THREE.Mesh(doughGeometry(), mat({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }));
  dough.castShadow = dough.receiveShadow = true;
  pie.add(dough);
  await step();
  const sauceMat = mat({ color: '#a32116', roughness: 0.42 }), cheeseMat = mat({ vertexColors: true, roughness: 0.34 });
  const layer = (m, geo) => { const me = new THREE.Mesh(geo, m); me.receiveShadow = true; me.visible = false; pie.add(me); return me; };
  const sauce = [0, 1].map((h) => layer(sauceMat, halfDisc(h, SAUCE_R, 4, 1, () => 0.068)));
  const cheese = [layer(cheeseMat, cheeseGeometry(0))];
  await step();
  cheese.push(layer(cheeseMat, cheeseGeometry(1)));
  await step();
  const tops = createToppings(mat, phys);
  tops.meshes.forEach((m) => pie.add(m));
  const spots = [0, 1].map((h) => sampleHalf(h, R - 0.4, h * 7 + 3));

  // Hilos: tubos finitos que salen del borde del corte y bajan a la tabla; se mecen con el giro (resorte)
  const strMat = mat({ color: '#f0c76c', roughness: 0.38, clippingPlanes: [] }), strings = new THREE.Group(), r = rng(5);
  const pull = Array.from({ length: STRINGS * 2 }, (_, i) => {
    const len = 0.05 + r() * 0.07, wob = (r() - 0.5) * 0.05;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.09, -0.02), new THREE.Vector3(wob * 0.3, 0.08, len * 0.5), new THREE.Vector3(wob, 0.04, len * 0.9), new THREE.Vector3(wob * 0.6, 0.008, len)]);
    const geo = new THREE.TubeGeometry(curve, 12, 0.013 + r() * 0.008, 6), pos = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let j = 0; j <= 12; j++) { // gruesa arriba, se estira en el medio y termina en gota
      const t = j / 12, f = 1.5 - 1.1 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 1.2 * ramp(0.82, 1, t);
      curve.getPointAt(t, c);
      for (let k = 0; k <= 6; k++) { const q = j * 7 + k; v.fromBufferAttribute(pos, q).sub(c).multiplyScalar(f).add(c); pos.setXYZ(q, v.x, v.y, v.z); }
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, strMat), pivot = new THREE.Group();
    m.castShadow = true;
    pivot.add(m);
    strings.add(pivot);
    return { pivot, t: (i % STRINGS + 0.2 + r() * 0.6) / STRINGS, a: 0, v: 0, k: 0.6 + r() * 0.8 };
  });
  strings.visible = false;
  pie.add(strings);
  const placeStrings = (cuts, on) => {
    strings.visible = on && cuts.length > 0;
    pull.forEach((s, i) => {
      const c = cuts[Math.floor(i / STRINGS)];
      s.pivot.visible = Boolean(c);
      if (!c) return;
      s.pivot.position.set(c.a[0] + (c.b[0] - c.a[0]) * s.t, 0, c.a[1] + (c.b[1] - c.a[1]) * s.t);
      s.base = Math.atan2(c.out[0], c.out[1]);
      s.pivot.rotation.y = s.base;
    });
  };
  const swing = (dt, vel) => {
    if (!strings.visible) return false;
    let moving = false;
    for (const s of pull) {
      s.v += (-vel * 9 * s.k - s.a) * 60 * dt; // se atrasan al girar y vuelven con un rebote
      s.v *= Math.exp(-7 * dt);
      s.a += s.v * dt;
      s.pivot.rotation.y = s.base + s.a;
      moving ||= Math.abs(s.v) > 1e-3 || Math.abs(s.a) > 1e-3;
    }
    return moving;
  };

  // --- Estado de cada mitad: el gusto que muestra y la animación en curso
  const halves = [0, 1].map(() => ({ pizza: null, items: [], mode: 'in', t: Infinity, tl: null }));
  let animating = 0, viewPlanes = VIEW.entera.planes, view = 'entera', viewTl = null;
  const has = (p, k) => Boolean(p?.toppings.includes(k));

  function showLayers(h, p) {
    sauce[h].visible = has(p, 'salsa');
    cheese[h].visible = has(p, 'muzzarella');
    cheese[h].scale.set(1, 1, 1);
  }
  // Una mitad cambia de gusto: los toppings viejos se levantan, el queso se derrite y los nuevos caen
  function setHalf(h, p, animate) {
    const s = halves[h];
    if (s.pizza === p) return;
    s.tl?.kill();
    const old = s.pizza;
    s.pizza = p;
    const place = () => {
      tops.clear(h);
      s.items = tops.place(h, p.toppings, spots[h], has(p, 'muzzarella') ? onCheese : has(p, 'salsa') ? () => 0.07 : () => 0.062);
      showLayers(h, p);
    };
    if (!animate) {
      place();
      s.mode = 'in';
      s.t = Infinity;
      tops.update(s.items, 'in', Infinity);
      return;
    }
    animating++;
    const lost = has(old, 'muzzarella') && !has(p, 'muzzarella');
    s.tl = gsap.timeline({ onComplete: () => { animating--; s.tl = null; }, onInterrupt: () => { animating--; } })
      .set(s, { mode: 'out', t: 1 })
      .to(s, { t: 0, duration: old ? 0.28 : 0.01, ease: 'power2.in' })
      .to(cheese[h].scale, { x: lost ? 0.85 : 1, y: lost ? 0 : 1, z: lost ? 0.85 : 1, duration: 0.28, ease: 'power2.in' }, 0)
      .add(() => {
        place();
        s.mode = 'in';
        s.t = 0;
        if (cheese[h].visible) cheese[h].scale.set(0.55, 3.2, 0.55); // un montón de queso que se derrite y se abre
      })
      .to(cheese[h].scale, { x: 1, y: 1, z: 1, duration: 0.75, ease: 'power3.out' }, '>')
      .to(s, { t: tops.END, duration: tops.END, ease: 'none' }, '<0.1');
  }

  // Tamaño y vista: la pizza se achica, cambia el recorte y vuelve con rebote
  const pieTarget = (size) => {
    const v = VIEW[size.vista];
    return { s: size.escala * v.zoom, z: v.shift * size.escala * v.zoom };
  };
  function setView(size, animate) {
    const v = VIEW[size.vista], to = pieTarget(size);
    const apply = () => { viewPlanes = v.planes; view = size.vista; pie.position.z = to.z; placeStrings(CUTS[view], true); };
    viewTl?.kill();
    if (!animate) { apply(); pie.scale.setScalar(to.s); return; }
    if (size.vista === view) { viewTl = gsap.to(pie.scale, { x: to.s, y: to.s, z: to.s, duration: 0.6, ease: 'back.out(2)' }); return; }
    viewTl = gsap.timeline()
      .to(pie.scale, { x: 0.55 * pie.scale.x, y: 0.55 * pie.scale.y, z: 0.55 * pie.scale.z, duration: 0.2, ease: 'power2.in' })
      .add(apply)
      .fromTo(pie.scale, { x: to.s * 0.6, y: to.s * 0.6, z: to.s * 0.6 }, { x: to.s, y: to.s, z: to.s, duration: 0.65, ease: 'back.out(2.2)' });
  }

  return {
    group,
    set({ a, b, size }, animate) {
      setHalf(0, a, animate);
      setHalf(1, b ?? a, animate);
      setView(size, animate);
    },
    /** Avanza las animaciones del cuadro (vel: giro de la tabla en rad por cuadro); true si algo se movió. */
    tick(dt, vel = 0) {
      const sw = swing(dt, vel);
      if (!animating && !viewTl?.isActive()) return sw;
      halves.forEach((s) => tops.update(s.items, s.mode, s.t));
      return true;
    },
    // los planos de recorte siguen a la pizza en el mundo (gira con la tabla)
    beforeDraw() { viewPlanes.forEach((p, i) => planes[i].copy(p).applyMatrix4(pie.matrixWorld)); },
    // precalentado: cada topping en cada mitad, queso y salsa a la vista; después vuelve a como estaba
    warm(on) {
      placeStrings(on ? CUTS.porcion : CUTS[view], true);
      if (on) {
        sauce.concat(cheese).forEach((m) => { m.visible = true; });
        [0, 1].forEach((h) => { tops.update(tops.place(h, tops.ALL, spots[h], onCheese), 'in', Infinity); });
        return;
      }
      [0, 1].forEach((h) => {
        tops.clear(h);
        const s = halves[h];
        if (s.pizza) { showLayers(h, s.pizza); tops.update(s.items, 'in', Infinity); } else sauce[h].visible = cheese[h].visible = false;
      });
    },
  };
}
