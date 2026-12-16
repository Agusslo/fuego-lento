import * as THREE from 'three';
import gsap from 'gsap';
import { idle } from './anim.js';

// El escenario 3D: renderer, luz de horno, tabla de madera, giro con inercia y el cambio de un producto a otro.
// Cada producto (pizza, empanada, pancho, hamburguesa, papas) es un módulo aparte que se baja recién cuando hace
// falta. Se arma de a pasos en momentos libres para no trabar la página (TBT bajo en celulares).

export const POSTER_W = 1000;
export const POSTER_H = 800; // aspecto 1,25: con el escenario más angosto la cámara se aleja (zoom)
export const BOARD_R = 1.7;
const MAX_PR = 1.5;
const SLOW_MS = 1000 / 45; // promedio de cuadro desde el que se baja la calidad
const IDLE_SPIN = 0.12; // rad/s: gira sola como en una bandeja
const FRICTION = 0.94; // inercia del giro con el dedo: cuánto conserva por cuadro de 60 fps
const OFF = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100); // plano de recorte que no corta nada

const LOADERS = {
  pizza: () => import('./pizza.js'),
  empanada: () => import('./empanada.js'),
  pancho: () => import('./pancho.js'),
  hamburguesa: () => import('./burger.js'),
  papas: () => import('./papas.js'),
};
export const KINDS = Object.keys(LOADERS);

// Luz de ambiente: una sala clara con paneles de luz (techo claro, piso oscuro), pasada a armónicos esféricos.
// Da casi lo mismo que un mapa de ambiente (RoomEnvironment + PMREM) sin compilar ni dibujar nada: ≈0,4 s menos
// de hilo ocupado en un celu. Se calcula una vez sobre una grilla de 64×32 direcciones.
function ovenProbe() {
  const W = 64, H = 32, WALL = 2, TOP = 4, PANEL = 8, INTENSITY = 0.1;
  const panels = [[0, 1, 0, 0.35], [-0.7, 0.45, 0.55, 0.25], [0.75, 0.4, -0.5, 0.25], [0.2, 0.3, 0.95, 0.2]]; // dirección y radio
  const sh = new THREE.SphericalHarmonics3(), basis = new Array(9), dir = new THREE.Vector3();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = ((i + 0.5) / W) * Math.PI * 2, ph = ((j + 0.5) / H) * Math.PI, y = Math.cos(ph), r = Math.sin(ph);
    dir.set(r * Math.cos(th), y, r * Math.sin(th));
    let v = WALL + (TOP - WALL) * Math.max(0, y) ** 3 - WALL * 0.85 * Math.max(0, -y);
    for (const [lx, ly, lz, s] of panels) if (dir.dot({ x: lx, y: ly, z: lz }) / Math.hypot(lx, ly, lz) > 1 - s * s) v += PANEL;
    const w = v * r * ((Math.PI * 2) / W) * (Math.PI / H); // radiancia × ángulo sólido del píxel
    THREE.SphericalHarmonics3.getBasisAt(dir, basis);
    sh.coefficients.forEach((c, k) => c.addScalar(basis[k] * w));
  }
  return new THREE.LightProbe(sh, INTENSITY);
}

// Tabla de madera: veta dibujada en un canvas, que gira con el producto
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
  const m = new THREE.Mesh(new THREE.CylinderGeometry(BOARD_R, BOARD_R - 0.03, 0.12, 96), [side, top, side]);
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

/**
 * Escenario sobre el canvas. Devuelve null sin WebGL.
 * `loaded` se cumple cuando el primer producto (`first`) está listo y precalentado.
 * @param {{canvas: HTMLCanvasElement, stage: HTMLElement, motion: boolean, first: {kind: string, order: object}}} opts
 */
export function createStage({ canvas, stage, motion, first }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // en producción no pregunta por cada shader: no espera al compilado
  const small = matchMedia('(max-width: 900px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PR));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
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

  // spin: el giro del usuario (tabla y producto juntos)
  const spin = new THREE.Group();
  scene.add(spin, contactShadow());

  // --- Productos: se bajan, se arman y se precalientan de a uno; `want` es el último pedido de show()
  const products = {}, loading = {};
  let current = null, want = first, dirty = true, ready = false, onScreen = true;

  // Materiales de un producto: todos transparentes (así se funden al salir sin recompilar: el shader no cambia)
  // y con dos planos de recorte propios (la pizza los usa para media y porción; los demás quedan sin cortar)
  const kit = () => {
    const planes = [OFF.clone(), OFF.clone()], materials = [];
    const mat = (o) => {
      const m = new THREE.MeshStandardMaterial({ transparent: true, clippingPlanes: planes, clipShadows: true, ...o });
      materials.push(m);
      return m;
    };
    return { planes, materials, mat, step: idle, motion };
  };

  function draw() {
    scene.updateMatrixWorld();
    for (const p of Object.values(products)) if (p.group.visible) p.beforeDraw?.();
    renderer.render(scene, cam);
  }

  // Base: luz de ambiente y tabla, antes que cualquier producto (sus shaders se compilan ya con esa luz)
  const base = (async () => {
    await idle();
    scene.add(ovenProbe());
    await idle();
    spin.add(board());
    resize();
  })();

  async function load(kind) {
    if (products[kind]) return products[kind];
    loading[kind] ??= (async () => {
      await base;
      const mod = await LOADERS[kind]();
      await idle();
      const k = kit(), p = await mod.build(k);
      p.materials = k.materials;
      p.group.visible = false;
      spin.add(p.group);
      // precalentado: todo a la vista, compilado en paralelo y un dibujo real con sombra antes de mostrarlo
      await idle();
      p.group.visible = true;
      p.warm?.(true);
      await renderer.compileAsync(scene, cam);
      await idle();
      const shown = current;
      if (shown && shown !== p) shown.group.visible = false;
      draw();
      if (shown && shown !== p) shown.group.visible = true;
      p.warm?.(false);
      p.group.visible = false;
      if (ready) draw(); // en la misma tarea: el canvas que se ve no llega a mostrar el dibujo de prueba
      products[kind] = p;
      dirty = true;
      return p;
    })();
    return loading[kind];
  }

  // Fundido: opacidad de todos los materiales del producto (son transparentes de entrada)
  const fade = (p, o) => p.materials.forEach((m) => { m.opacity = o; });

  /** Muestra un producto: el que estaba sale (escala, giro y fundido) y el nuevo entra con rebote suave. */
  async function show(kind, order, animate = motion) {
    want = { kind, order };
    const p = await load(kind);
    if (want.kind !== kind || !ready) return;
    order = want.order;
    if (p === current) { p.set(order, animate); dirty = true; return; }
    const prev = current;
    current = p;
    if (prev) {
      prev.tl?.kill();
      if (!animate) { prev.group.visible = false; prev.group.scale.setScalar(1); prev.group.rotation.y = 0; fade(prev, 1); } else {
        const o = { v: 1 };
        prev.tl = gsap.timeline({ onUpdate: () => { dirty = true; }, onComplete: () => { prev.group.visible = false; prev.group.scale.setScalar(1); prev.group.rotation.y = 0; fade(prev, 1); } })
          .to(prev.group.scale, { x: 0.55, y: 0.55, z: 0.55, duration: 0.34, ease: 'power2.in' }, 0)
          .to(prev.group.rotation, { y: '+=1.1', duration: 0.34, ease: 'power2.in' }, 0)
          .to(o, { v: 0, duration: 0.26, ease: 'none', onUpdate: () => fade(prev, o.v) }, 0.08);
      }
    }
    p.tl?.kill();
    p.group.visible = true;
    p.set(order, animate);
    if (!animate) { p.group.scale.setScalar(1); p.group.rotation.y = 0; fade(p, 1); dirty = true; return; }
    const o = { v: 0 };
    fade(p, 0);
    p.tl = gsap.timeline({ delay: prev ? 0.22 : 0, onUpdate: () => { dirty = true; } })
      .fromTo(p.group.scale, { x: 0.6, y: 0.6, z: 0.6 }, { x: 1, y: 1, z: 1, duration: 0.7, ease: 'back.out(1.5)' }, 0)
      .fromTo(p.group.rotation, { y: -0.9 }, { y: 0, duration: 0.7, ease: 'power3.out' }, 0)
      .to(o, { v: 1, duration: 0.25, ease: 'none', onUpdate: () => fade(p, o.v) }, 0);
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
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(stage);

  // Arrastrar gira con inercia (también con el dedo: el escenario deja el scroll vertical al navegador).
  // Al soltar, la inercia se frena sola y vuelve de a poco al giro lento de bandeja.
  let vel = 0, drag = null, rest = 1;
  stage.addEventListener('pointerdown', (e) => { drag = e.clientX; vel = 0; rest = 0; stage.setPointerCapture(e.pointerId); });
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
    rest = 0;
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

  // Un cuadro por tick de GSAP (el mismo de Lenis y ScrollTrigger); fuera de pantalla o con la pestaña oculta no se dibuja.
  // Con movimiento reducido no gira sola y solo se dibuja si algo cambió.
  gsap.ticker.add((time, dtMs) => {
    if (!ready || document.hidden || !onScreen) return;
    const dt = Math.min(dtMs, 100) / 1000, f = dt * 60;
    if (drag === null && Math.abs(vel) > 1e-4) {
      spin.rotation.y += vel * f;
      vel *= FRICTION ** f;
      dirty = true;
    } else if (drag === null && motion) {
      rest = Math.min(1, rest + dt * 0.8); // vuelve al giro de bandeja sin arrancar de golpe
      spin.rotation.y += IDLE_SPIN * dt * rest * rest;
      dirty = true;
    }
    for (const p of Object.values(products)) if (p.group.visible && p.tick(dt)) dirty = true;
    if (!dirty) return;
    dirty = false;
    draw();
    quality.sample(dtMs);
  });

  // Captura un producto entero y quieto a w×h px (solo la usa el generador de posters)
  async function snapshot(kind, order, w, h) {
    const p = await load(kind), pr = renderer.getPixelRatio(), rot = spin.rotation.y, was = current;
    Object.values(products).forEach((q) => { q.group.visible = q === p; });
    p.set(order, false);
    p.group.scale.setScalar(1);
    p.group.rotation.y = 0;
    fade(p, 1);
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
    Object.values(products).forEach((q) => { q.group.visible = q === was; });
    return fetch(url).then((r) => r.blob());
  }

  const api = { ready: false, show, nudge, snapshot, preload: load, loaded: null };
  // Se arma en momentos libres: base, el primer producto y su precalentado, cada cosa en su turno
  api.loaded = (async () => {
    await load(first.kind);
    ready = api.ready = true;
    const { kind, order } = want;
    await show(kind, order, false);
    draw();
  })();
  return api;
}
