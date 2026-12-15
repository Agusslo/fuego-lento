import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import gsap from 'gsap';
import { createToppings, sampleHalf } from './toppings.js';
import { noise2, spots, wobble, ramp } from './noise.js';

// La pizza 3D, hecha toda con código (sin modelos ni texturas para bajar): masa con borde irregular, salsa,
// queso derretido y toppings instanciados que caen. Cada mitad tiene su gusto. Se gira arrastrando.

export const POSTER_W = 1000;
export const POSTER_H = 800; // aspecto 1,25: con el escenario más angosto la cámara se aleja (zoom)
export const R = 1.5; // radio de la pizza grande
const MAX_PR = 1.5;
const SLOW_MS = 1000 / 45; // promedio de cuadro desde el que se baja la calidad
const IDLE_SPIN = 0.12; // rad/s: gira sola como en una bandeja
const CHEESE_R = R - 0.27;
const SAUCE_R = R - 0.2;
const HALF_ANGLE = Math.PI; // cada mitad: θ de h·π a (h+1)·π, con (x, z) = (r cos θ, −r sin θ)

// --- Geometrías

// Masa: perfil (radio, alto) girado, con el borde deformado según el ángulo y colores de horno por vértice
function doughGeometry() {
  const prof = [[0, 0], [R * 0.5, 0], [R - 0.07, 0], [R - 0.015, 0.035], [R, 0.085], [R - 0.012, 0.145], [R - 0.05, 0.195], [R - 0.11, 0.21],
    [R - 0.17, 0.17], [R - 0.21, 0.1], [R - 0.26, 0.068], [R * 0.6, 0.06], [R * 0.3, 0.06], [0, 0.06]];
  // el perfil pasa por una curva suave con muchos puntos: borde redondo y manchas de horno sin escalones
  const curve = new THREE.CatmullRomCurve3(prof.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  let g = new THREE.LatheGeometry(curve.getPoints(56).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y)), 256);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g); // la costura del giro queda soldada: sin línea en las normales
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const golden = new THREE.Color('#cf8536'), deep = new THREE.Color('#94501f'), char = new THREE.Color('#2b170c');
  const flour = new THREE.Color('#dcb47a'), inner = new THREE.Color('#e7bf80'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z), th = Math.atan2(-z, x), rim = Math.max(0, (r - (R - 0.3)) / 0.3);
    const k = 1 + wobble(th, 1) * Math.min(1, r / (R - 0.3)) ** 3;
    x *= k; z *= k;
    y += rim * (0.035 * Math.sin(5 * th + 0.7) + 0.02 * Math.sin(11 * th + 2.3) + 0.012 * noise2(x * 6, z * 6));
    pos.setXYZ(i, x, y, z);
    // borde dorado con manchas de leña (más en lo alto), base enharinada
    const n = spots(x * 6 + y * 2, z * 6 - y * 2);
    if (y < 0.02) c.copy(flour).lerp(char, 0.55 * ramp(0.62, 0.8, n));
    else if (rim > 0) c.copy(golden).lerp(deep, ramp(0.3, 0.75, noise2(x * 1.7, z * 1.7)) * 0.8).lerp(char, 0.9 * ramp(0.58, 0.7, n) * Math.min(1, y / 0.12));
    else c.copy(inner);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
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
const cheeseTop = (x, z, u) => 0.088 + 0.024 * noise2(x * 2.6 + 9, z * 2.6) - 0.022 * u ** 6;
const onCheese = (x, z) => cheeseTop(x, z, Math.hypot(x, z) / CHEESE_R);
function cheeseGeometry(h) {
  const g = halfDisc(h, CHEESE_R, 48, 2.6, cheeseTop);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const cream = new THREE.Color('#f2cc72'), gold = new THREE.Color('#d48a36'), spot = new THREE.Color('#a3521b'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), u = Math.hypot(x, z) / CHEESE_R;
    c.copy(cream).lerp(gold, Math.min(1, 0.45 * ramp(0.45, 0.8, spots(x * 3, z * 3 + 4)) + u ** 5 * 0.7)).lerp(spot, 0.55 * ramp(0.58, 0.78, spots(x * 7, z * 7 + 2)));
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Tabla de madera: veta dibujada en un canvas, que gira con la pizza
function board() {
  const cv = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), x = cv.getContext('2d');
  x.fillStyle = '#5c381c';
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    const y0 = (i * 37) % 512 + Math.sin(i) * 6;
    x.strokeStyle = `rgba(${i % 3 ? '45,24,10' : '190,130,80'},${0.08 + (i % 5) * 0.03})`;
    x.lineWidth = 1 + (i % 4);
    x.beginPath();
    for (let s = 0; s <= 512; s += 16) x.lineTo(s, y0 + Math.sin(s / 70 + i) * 5 + Math.sin(s / 23 + i * 2) * 1.5);
    x.stroke();
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  const side = new THREE.MeshStandardMaterial({ color: '#4f2f17', roughness: 0.8 });
  const top = new THREE.MeshStandardMaterial({ map, roughness: 0.72 });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.13, R * 1.11, 0.12, 96), [side, top, side]);
  m.position.y = -0.064;
  m.receiveShadow = true;
  return m;
}

// Sombra de contacto difusa: un degradé radial bajo la tabla
function contactShadow() {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,.65)');
  g.addColorStop(0.7, 'rgba(0,0,0,.25)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.13;
  return m;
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
 * Escena de la pizza sobre el canvas del escenario. Devuelve null sin WebGL.
 * @param {{canvas: HTMLCanvasElement, stage: HTMLElement, motion: boolean}} opts
 */
export function createPizza({ canvas, stage, motion }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const small = matchMedia('(max-width: 900px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PR));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  pmrem.dispose();

  const cam = new THREE.PerspectiveCamera(26, POSTER_W / POSTER_H, 0.1, 50);
  cam.position.set(0, 4.07, 4.92);
  cam.lookAt(0, -0.18, 0);

  // Luz de horno: principal cálida con sombra, contraluz de brasa y relleno
  const key = new THREE.DirectionalLight('#ffd9ad', 2);
  key.position.set(-2.6, 6, 3.2);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 2, far: 13 });
  key.shadow.mapSize.setScalar(small ? 512 : 1024);
  key.shadow.radius = 3;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.015;
  const rim = new THREE.DirectionalLight('#ff6a2b', 1.6);
  rim.position.set(3.5, 2.2, -4);
  scene.add(key, rim, new THREE.HemisphereLight('#ffd9b3', '#2a140c', 0.3));

  // spin: giro del usuario; pie: la pizza (escala, corrimiento y recorte de la vista)
  const spin = new THREE.Group(), pie = new THREE.Group();
  spin.add(board(), pie);
  scene.add(spin, contactShadow());

  const planes = [OFF.clone(), OFF.clone()]; // en el mundo: se recalculan cada cuadro desde la vista
  let viewPlanes = VIEW.entera.planes;
  const clip = { clippingPlanes: planes, clipShadows: true };
  const doughMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, ...clip });
  const sauceMat = new THREE.MeshStandardMaterial({ color: '#a32116', roughness: 0.42, ...clip });
  const cheeseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, ...clip });
  const dough = new THREE.Mesh(doughGeometry(), doughMat);
  dough.castShadow = dough.receiveShadow = true;
  pie.add(dough);
  const layer = (mat, geo) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.visible = false; pie.add(m); return m; };
  const sauce = [0, 1].map((h) => layer(sauceMat, halfDisc(h, SAUCE_R, 4, 1, () => 0.068)));
  const cheese = [0, 1].map((h) => layer(cheeseMat, cheeseGeometry(h)));
  const tops = createToppings(clip);
  tops.meshes.forEach((m) => pie.add(m));
  const spots = [0, 1].map((h) => sampleHalf(h, R - 0.4, h * 7 + 3));

  // --- Estado de cada mitad: el gusto que muestra y la animación en curso
  const halves = [0, 1].map(() => ({ pizza: null, items: [], mode: 'in', t: Infinity, tl: null }));
  let animating = 0, dirty = true, ready = false, pending = null, view = 'entera', viewTl = null;
  const has = (p, k) => Boolean(p?.toppings.includes(k));

  function showLayers(h, p) {
    sauce[h].visible = has(p, 'salsa');
    cheese[h].visible = has(p, 'muzzarella');
    cheese[h].scale.set(1, 1, 1);
  }
  // Una mitad cambia de gusto: los toppings viejos se levantan, el queso se derrite y los nuevos caen con rebote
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
      dirty = true;
      return;
    }
    animating++;
    const lost = has(old, 'muzzarella') && !has(p, 'muzzarella');
    s.tl = gsap.timeline({ onComplete: () => { animating--; s.tl = null; }, onInterrupt: () => { animating--; } })
      .set(s, { mode: 'out', t: 1 })
      .to(s, { t: 0, duration: 0.28, ease: 'power2.in' })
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
    const apply = () => { viewPlanes = v.planes; view = size.vista; pie.position.z = to.z; dirty = true; };
    viewTl?.kill();
    if (!animate) { apply(); pie.scale.setScalar(to.s); return; }
    if (size.vista === view) { viewTl = gsap.to(pie.scale, { x: to.s, y: to.s, z: to.s, duration: 0.6, ease: 'back.out(2)' }); return; }
    viewTl = gsap.timeline()
      .to(pie.scale, { x: 0.55 * pie.scale.x, y: 0.55 * pie.scale.y, z: 0.55 * pie.scale.z, duration: 0.2, ease: 'power2.in' })
      .add(apply)
      .fromTo(pie.scale, { x: to.s * 0.6, y: to.s * 0.6, z: to.s * 0.6 }, { x: to.s, y: to.s, z: to.s, duration: 0.65, ease: 'back.out(2.2)' });
  }

  /** El pedido que se ve: a y b son las pizzas de cada mitad (b = a si es entera), size el tamaño de config.js. */
  let shown = null;
  function setOrder({ a, b, size }, animate = motion) {
    if (!ready) { pending = { a, b, size }; return; }
    shown = { a, b, size };
    setHalf(0, a, animate);
    setHalf(1, b ?? a, animate);
    setView(size, animate);
  }

  // --- Encuadre: el canvas ocupa el escenario; si es más angosto que el poster, la cámara se aleja (zoom)
  let cw = 0, ch = 0;
  function resize() {
    const r = stage.getBoundingClientRect(), w = Math.round(r.width), h = Math.round(r.height);
    if (!w || !h || (w === cw && h === ch)) return;
    cw = w; ch = h;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.zoom = Math.min(1, cam.aspect / (POSTER_W / POSTER_H));
    cam.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(stage);
  let onScreen = true;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(stage);

  // Arrastrar gira la pizza con inercia (también con el dedo: el escenario deja el scroll vertical al navegador)
  let vel = 0, drag = null;
  stage.addEventListener('pointerdown', (e) => { drag = e.clientX; vel = 0; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', (e) => {
    if (drag === null) return;
    vel = (e.clientX - drag) * 0.011;
    drag = e.clientX;
    spin.rotation.y += vel;
    dirty = true;
  });
  const up = () => { drag = null; };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  /** Para el teclado: gira un paso (±1). */
  const nudge = (dir) => {
    if (motion) gsap.to(spin.rotation, { y: spin.rotation.y + dir * 0.5, duration: 0.5, ease: 'power2.out', onUpdate: () => { dirty = true; } });
    else { spin.rotation.y += dir * 0.5; dirty = true; }
  };

  // Si los cuadros tardan de más baja la calidad de a un paso: sombra más chica, resolución, sin sombra
  const quality = (() => {
    let n = 0, sum = 0, level = 0;
    const steps = [
      () => { key.shadow.mapSize.setScalar(256); key.shadow.map?.dispose(); key.shadow.map = null; },
      () => { renderer.setPixelRatio(1); renderer.setSize(cw, ch, false); },
      () => { renderer.shadowMap.enabled = false; },
    ];
    return {
      sample(dtMs) {
        if (!motion || level >= steps.length || dtMs > 100) return; // pestaña de fondo o tirón aislado: no cuenta
        if (++n < 120) { sum += dtMs; return; }
        if (sum / n > SLOW_MS) { steps[level++](); dirty = true; }
        n = sum = 0;
      },
    };
  })();

  function draw() {
    scene.updateMatrixWorld();
    viewPlanes.forEach((p, i) => planes[i].copy(p).applyMatrix4(pie.matrixWorld));
    renderer.render(scene, cam);
  }

  // Un cuadro por tick de GSAP; fuera de pantalla o con la pestaña oculta no se dibuja.
  // Con movimiento reducido no gira sola y solo se dibuja si algo cambió.
  gsap.ticker.add((time, dtMs) => {
    if (!ready || document.hidden || !onScreen) return;
    const dt = Math.min(dtMs, 100) / 1000;
    if (drag === null && Math.abs(vel) > 1e-4) {
      spin.rotation.y += vel * dt * 60;
      vel *= 0.94 ** (dt * 60);
      dirty = true;
    } else if (drag === null && motion) {
      spin.rotation.y += IDLE_SPIN * dt;
      dirty = true;
    }
    if (animating || viewTl?.isActive()) {
      halves.forEach((s) => tops.update(s.items, s.mode, s.t));
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    draw();
    quality.sample(dtMs);
  });

  // Precalentado: todo visible (cada topping en cada mitad, queso y salsa) y un dibujo real con sombra, antes de
  // mostrar el canvas. Así el primer cambio de gusto no compila nada y no traba.
  async function warmUp() {
    resize();
    sauce.concat(cheese).forEach((m) => { m.visible = true; });
    [0, 1].forEach((h) => { halves[h].items = tops.place(h, tops.ALL, spots[h], onCheese); tops.update(halves[h].items, 'in', Infinity); });
    await renderer.compileAsync(scene, cam);
    draw();
    [0, 1].forEach((h) => { tops.clear(h); halves[h].items = []; });
  }

  // Captura la pizza `p` entera, quieta, a w×h px (solo la usa el generador de posters)
  function snapshot(p, w, h, size) {
    const pr = renderer.getPixelRatio(), rot = spin.rotation.y, was = shown;
    setOrder({ a: p, b: p, size }, false);
    spin.rotation.y = 0;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.zoom = 1;
    cam.updateProjectionMatrix();
    draw();
    const url = canvas.toDataURL('image/webp', 0.86); // sincrónico: el buffer se borra al cambiar de tamaño
    renderer.setPixelRatio(pr);
    cw = ch = 0;
    resize();
    spin.rotation.y = rot;
    if (was) setOrder(was, false);
    return fetch(url).then((r) => r.blob());
  }

  const api = { ready: false, setOrder, nudge, snapshot, loaded: null };
  // Nada que descargar: se arma en el próximo momento libre para no demorar el primer pintado
  api.loaded = new Promise((res) => requestAnimationFrame(() => setTimeout(res))).then(warmUp).then(() => {
    ready = api.ready = true;
    if (pending) setOrder(pending, false);
    pending = null;
    spin.rotation.y = 0;
    draw();
  });
  return api;
}
