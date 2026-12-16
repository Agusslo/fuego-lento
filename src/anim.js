// Caída con squash & stretch para todo lo que cae en el 3D: toppings, empanadas, capas, papas, sésamo.
// Sin GSAP por pieza: el cuadro calcula la pose de cada una a partir de cuánto tiempo pasó.

export const FALL = 0.42; // segundos que tarda en caer
export const HEIGHT = 1.3; // desde dónde cae
const SETTLE = 0.5; // segundos que dura el rebote del aplastado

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
  const sy = 1 - 0.24 * Math.exp(-u * 9) * Math.cos(u * 20);
  return { y: 0, sx: 1 / Math.sqrt(sy), sy, done: false };
}
export const DROP_END = FALL + SETTLE;
const REST = Object.freeze({ y: 0, sx: 1, sy: 1, done: true });

/** Cede el hilo principal hasta un momento libre (requestIdleCallback; si no está, setTimeout). */
export const idle = () => new Promise((res) => (window.requestIdleCallback ? requestIdleCallback(() => res(), { timeout: 400 }) : setTimeout(res, 16)));
