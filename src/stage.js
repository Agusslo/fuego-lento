import * as THREE from 'three';
import gsap from 'gsap';
import { idle } from './anim.js';

// Cede el hilo (input y pintado pasan primero) sin esperar a que esté libre
const yieldNow = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise((res) => setTimeout(res, 0)));
// Cede hasta después del próximo cuadro: con el 3D a la vista, un paso de armado por cuadro (scheduler.yield deja
// encadenar varios pasos sin dibujar y el cuadro se estira)
const afterFrame = () => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));

// El escenario 3D: renderer, luz de horno, tabla de madera, giro con inercia y el cambio de un producto a otro.
// Cada producto (pizza, empanada, pancho, hamburguesa, papas) es un módulo aparte que se baja recién cuando hace
// falta. Se arma de a pasos (cediendo el hilo entre uno y otro) para no trabar la página.

export const POSTER_W = 1000;
export const POSTER_H = 800; // aspecto 1,25: con el escenario más angosto la cámara se aleja (zoom)
export const BOARD_R = 1.7;
const MAX_PR = 1.5;
const SLOW_MS = 1000 / 45; // promedio de cuadro desde el que se baja la calidad
const IDLE_SPIN = 0.12; // rad/s: gira sola como en una bandeja
const FRICTION = 0.94; // inercia del giro con el dedo: cuánto conserva por cuadro de 60 fps
const OFF = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100); // plano de recorte que no corta nada
// ?trace: marca (performance.mark 'fl:move') el primer cuadro dibujado con el cambio de producto en marcha. Solo para medir
const TRACE = typeof location !== 'undefined' && /[?&]trace\b/.test(location.search);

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

// Fundido sin transparencia: los fragmentos se descartan con un ruido de pantalla según la opacidad (screen-door).
// El material sigue opaco (sin ordenar ni mezclar) y cambiar la opacidad no recompila nada: es un uniform.
// Misma función para todos los materiales: three la usa como clave del programa, así se comparte.
function ditherFade(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (opacity < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= opacity) discard;`);
}

// Oclusión de contacto: un degradé radial oscuro, el mismo para todos los productos (cada uno lo escala a su base)
function aoTexture() {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,.75)');
  g.addColorStop(0.55, 'rgba(0,0,0,.4)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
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
  g.addColorStop(0.9, 'rgba(0,0,0,.35)'); // borde de la tabla
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  // apenas más grande que la tabla: si llega al borde del canvas, el corte se ve como un cuadrado
  const size = (BOARD_R + 0.12) * 2;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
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
  let current = null, want = first, dirty = true, ready = false, onScreen = true, traceMove = false, traceStill = false;

  // Materiales de un producto: opacos, con fundido por dither (ditherFade) y dos planos de recorte propios
  // (la pizza los usa para media y porción; los demás quedan sin cortar). phys: para brillos (clearcoat, sheen).
  // ao(w, d): mancha de oclusión de contacto de w×d apoyada en la tabla.
  const AO = aoTexture();
  const kit = () => {
    const planes = [OFF.clone(), OFF.clone()], materials = [];
    const add = (m) => { m.onBeforeCompile = ditherFade; materials.push(m); return m; };
    const mat = (o) => add(new THREE.MeshStandardMaterial({ clippingPlanes: planes, clipShadows: true, ...o }));
    const phys = (o) => add(new THREE.MeshPhysicalMaterial({ clippingPlanes: planes, clipShadows: true, ...o }));
    const aoMat = new THREE.MeshBasicMaterial({ map: AO, transparent: true, depthWrite: false, clippingPlanes: planes });
    materials.push(aoMat);
    const ao = (w, d = w) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), aoMat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.002;
      m.renderOrder = -1;
      return m;
    };
    return { planes, materials, mat, phys, ao, step: idle, motion };
  };

  function draw() {
    scene.updateMatrixWorld();
    for (const p of Object.values(products)) if (p.group.visible) p.beforeDraw?.();
    renderer.render(scene, cam);
  }

  // Base: luz de ambiente y tabla, antes que cualquier producto (sus shaders se compilan ya con esa luz)
  const base = (async () => {
    await yieldNow();
    scene.add(ovenProbe());
    await yieldNow();
    spin.add(board());
    resize();
    await renderer.compileAsync(scene, cam); // la tabla y la luz: los productos se compilan aparte (load)
  })();

  // Mientras un producto entra o sale, la precarga espera: el armado de otro no le roba cuadros a la transición
  let moving = 0;
  // El que se está esperando (el primero o el que se tocó) no espera momentos libres: solo cede el hilo entre pasos
  const calm = async (urgent) => {
    if (urgent()) return ready ? afterFrame() : yieldNow();
    await idle();
    while (!urgent() && moving) await idle();
  };

  async function load(kind) {
    if (products[kind]) return products[kind];
    loading[kind] ??= (async () => {
      const urgent = () => want.kind === kind;
      const modP = LOADERS[kind](); // se baja mientras se arma la base
      await base;
      const mod = await modP;
      await calm(urgent);
      const k = kit(), p = await mod.build({ ...k, step: () => calm(urgent) });
      p.kind = kind;
      p.materials = k.materials;
      p.casters = [];
      p.group.traverse((o) => { if (o.castShadow) p.casters.push(o); });
      // precalentado: todo a la vista, compilado en paralelo fuera de la escena (el ticker no lo dibuja a medio compilar)
      // y un dibujo real con sombra antes de mostrarlo
      await calm(urgent);
      p.warm?.(true);
      await renderer.compileAsync(p.group, cam, scene);
      await calm(urgent);
      spin.add(p.group);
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

  // Fundido por dither (ver ditherFade); la sombra del que sale se apaga a mitad de camino
  const fade = (p, o) => {
    p.fadeV = o;
    p.materials.forEach((m) => { m.opacity = o; });
    p.casters.forEach((m) => { m.castShadow = o > 0.5; });
  };
  const park = (p) => { p.group.visible = false; p.group.scale.setScalar(1); p.group.rotation.y = 0; fade(p, 1); };
  const busy = (tl) => { moving++; tl.eventCallback('onComplete', () => { moving--; tl.data?.(); }).eventCallback('onInterrupt', () => { moving--; }); return tl; };

  // Sale el que está (0,25 s: se achica, gira y se funde) en el mismo cuadro del clic
  function leave(p, animate) {
    p.tl?.kill();
    if (!animate) { park(p); return; }
    const o = { v: p.fadeV ?? 1 };
    p.tl = busy(gsap.timeline({ onUpdate: () => { dirty = true; } })
      .to(p.group.scale, { x: 0.6, y: 0.6, z: 0.6, duration: 0.25, ease: 'power2.in' }, 0)
      .to(p.group.rotation, { y: '+=1.1', duration: 0.25, ease: 'power2.in' }, 0)
      .to(o, { v: 0, duration: 0.2, ease: 'power1.in', onUpdate: () => fade(p, o.v) }, 0.05));
    p.tl.data = () => park(p);
  }
  // Entra el nuevo (0,45 s: crece con un rebote suave y termina de girar), superpuesto con la salida. Si llegó tarde
  // (se estaba armando cuando lo pidieron), entra más rápido: quieto a los 0,45 s del clic o lo antes posible después
  const ENTER = 0.45, ENTER_MIN = 0.2;
  function enter(p, order, animate, late = 0) {
    p.tl?.kill();
    const was = p.group.visible; // estaba saliendo y lo volvieron a elegir: sigue desde donde está
    p.group.visible = true;
    p.set(order, false); // entra ya armado, con el pop; la lluvia de ingredientes es para cambios dentro de la categoría
    if (!animate) { p.group.scale.setScalar(1); p.group.rotation.y = 0; fade(p, 1); dirty = true; return; }
    const o = { v: was ? p.fadeV : 0 };
    fade(p, o.v);
    if (!was) { p.group.scale.setScalar(0.6); p.group.rotation.y = -0.9; }
    const dur = Math.min(ENTER, Math.max(ENTER_MIN, ENTER - late));
    p.tl = busy(gsap.timeline({ onUpdate: () => { dirty = true; } })
      .to(p.group.scale, { x: 1, y: 1, z: 1, duration: dur, ease: 'back.out(1.4)' }, 0)
      .to(p.group.rotation, { y: 0, duration: dur, ease: 'power3.out' }, 0)
      .to(o, { v: 1, duration: 0.15, ease: 'none', onUpdate: () => fade(p, o.v) }, 0));
  }

  /** Muestra un producto: el que estaba sale ya mismo y el nuevo entra superpuesto (o apenas termina de armarse). */
  async function show(kind, order, animate = motion) {
    const asked = performance.now();
    want = { kind, order };
    if (!ready) { load(kind); return; } // al terminar de arrancar se muestra `want`
    traceMove = traceStill = TRACE;
    if (current?.kind === kind) { current.set(order, animate); dirty = true; return; }
    if (current) { leave(current, animate); current = null; dirty = true; }
    const p = await load(kind);
    if (want.kind !== kind || current === p) return;
    current = p;
    enter(p, want.order, animate, (performance.now() - asked) / 1000);
  }

  // Precarga en momentos libres, en el orden pedido; prioritize(kind) pasa uno al frente de la cola
  let queue = [], pumping = false;
  async function pump() {
    if (pumping) return;
    pumping = true;
    while (queue.length) await load(queue.shift()).catch((err) => console.warn('No se pudo precargar', err));
    pumping = false;
  }
  const preloadAll = (kinds) => { queue = kinds.filter((k) => !products[k]); pump(); };
  const prioritize = (kind) => { if (products[kind] || loading[kind]) return; queue = [kind, ...queue.filter((k) => k !== kind)]; pump(); };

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
    const turn = drag === null ? vel * f : vel; // giro de este cuadro (los hilos de queso se mecen con él)
    let busyNow = moving > 0;
    for (const p of Object.values(products)) if (p.group.visible && p.tick(dt, turn)) { dirty = true; busyNow = true; }
    if (traceStill && current && !busyNow) { traceStill = false; performance.mark('fl:still'); } // ?trace: el producto nuevo quedó quieto
    if (!dirty) return;
    dirty = false;
    draw();
    quality.sample(dtMs);
    if (traceMove) { traceMove = false; performance.mark('fl:move'); }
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
    const url = canvas.toDataURL('image/webp', 0.8); // sincrónico: el buffer se borra al cambiar de tamaño
    renderer.setPixelRatio(pr);
    cw = ch = 0;
    resize();
    spin.rotation.y = rot;
    Object.values(products).forEach((q) => { q.group.visible = q === was; });
    return fetch(url).then((r) => r.blob());
  }

  const api = { ready: false, show, nudge, snapshot, preload: load, preloadAll, prioritize, loaded: null };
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
