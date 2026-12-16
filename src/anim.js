// Caída con squash & stretch para todo lo que cae en el 3D: toppings, empanadas, capas, papas, sésamo.
// Sin GSAP por pieza: el cuadro calcula la pose de cada una a partir de cuánto tiempo pasó.

export const FALL = 0.28; // segundos que tarda en caer
export const HEIGHT = 1.3; // desde dónde cae
const SETTLE = 0.3; // segundos que dura el rebote del aplastado
export const MAX_STAGGER = 0.35; // lo último de un producto empieza a caer a lo sumo a los 0,35 s

/**
 * Pose de algo que cae: t = segundos desde que empezó (negativo: todavía no salió).
 * y: cuánto le falta caer (1 arriba, 0 apoyado). sy: estirado al caer, aplastado al tocar y vuelve a 1. sx compensa el volumen.
 * @returns {{y: number, sx: number, sy: number, done: boolean} | null} null antes de salir
 */
export function drop(t) {
  if (t < 0) return null;
  if (t < FALL) {
    const p = t / FALL;
    const sy = 1 + 0.12 * p * p;
    return { y: 1 - p * p, sx: 1 / Math.sqrt(sy), sy, done: false };
  }
  const u = t - FALL;
  if (u > SETTLE) return REST; // también para t = Infinity (ya apoyado, sin animación)
  const sy = 1 - 0.24 * Math.exp(-u * 15) * Math.cos(u * 32);
  return { y: 0, sx: 1 / Math.sqrt(sy), sy, done: false };
}
export const DROP_END = FALL + SETTLE;
const REST = Object.freeze({ y: 0, sx: 1, sy: 1, done: true });

/** Cede el hilo principal hasta un momento libre (requestIdleCallback; si no está, setTimeout). */
export const idle = () => new Promise((res) => (window.requestIdleCallback ? requestIdleCallback(() => res(), { timeout: 50 }) : setTimeout(res, 16)));

const OUT = 0.3; // segundos que tarda en irse lo que sale
const STAY = -100; // una pieza que ya estaba apoyada

/**
 * Piezas de un producto con nombre propio (key): al cambiar el pedido, las que ya no van suben un poco y se achican,
 * las que quedan no se mueven y las nuevas caen en orden (delay) con squash & stretch.
 * Cada pieza: { delay, draw(lift, sx, sy, k, age) }: lift = altura extra, sx/sy = aplastado, k = escala de 0 (no está) a 1,
 * age = segundos desde que empezó a caer (negativo: todavía no). Dos piezas que se van y entran pueden usar la misma
 * malla: mientras salen se dibujan solo las viejas y después solo las nuevas.
 */
export function createPieces() {
  let cur = new Map(), old = [], t = Infinity, wait = 0, end = 0;
  const hide = (p) => p.draw(0, 1, 1, 0, -1), rest = (p) => p.draw(0, 1, 1, 1, Infinity);
  return {
    /** @param {[string, object][]} next las piezas del pedido nuevo, de abajo arriba */
    set(next, animate) {
      old.forEach(hide);
      const keys = new Set(next.map(([k]) => k));
      const leaving = [...cur].filter(([k]) => !keys.has(k)).map(([, p]) => p);
      const entering = next.filter(([k]) => !cur.has(k)).map(([, p]) => p);
      const first = Math.min(...entering.map((p) => p.delay)), span = Math.max(0, ...entering.map((p) => p.delay)) - first;
      const k = span > MAX_STAGGER ? MAX_STAGGER / span : 1; // todo el escalonado entra en MAX_STAGGER
      entering.forEach((p) => { p.start = (p.delay - first) * k; });
      cur = new Map(next.map(([k, p]) => [k, cur.get(k) ?? p]));
      cur.forEach((p) => { if (!entering.includes(p)) p.start = STAY; });
      if (!animate) {
        leaving.forEach(hide);
        cur.forEach(rest);
        old = [];
        t = Infinity;
        return;
      }
      old = leaving;
      wait = leaving.length ? OUT : 0;
      end = wait + Math.max(0, ...entering.map((p) => p.start)) + DROP_END + 0.05;
      t = 0;
    },
    /** Avanza dt segundos; true mientras algo se mueve. */
    tick(dt) {
      if (t === Infinity) return false;
      t += dt;
      if (t < wait) {
        const u = t / wait;
        old.forEach((p) => p.draw(u * 0.3, 1, 1, 1 - u * u, Infinity));
        return true;
      }
      if (old.length) { old.forEach(hide); old = []; }
      cur.forEach((p) => {
        const age = t - wait - p.start, d = drop(age);
        if (d) p.draw(d.y * HEIGHT, d.sx, d.sy, 1, age); else hide(p);
      });
      if (t > end) t = Infinity;
      return true;
    },
    /** Vuelve a dibujar todo apoyado (después del precalentado). */
    redraw() { cur.forEach(rest); },
  };
}
