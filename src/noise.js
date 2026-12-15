// Ruido suave y determinístico: la pizza sale igual en cada carga, así el poster coincide con el 3D.

/** Números al azar repetibles (LCG): misma semilla, misma serie. */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

const N = 64; // grilla que se repite cada 64 unidades
const G = Float32Array.from({ length: N * N }, rng(7));
const at = (i, j) => G[(i & (N - 1)) * N + (j & (N - 1))];
const smooth = (t) => t * t * (3 - 2 * t);

/** Ruido de valor en 2D, de 0 a 1. */
export function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), sx = smooth(x - i), sy = smooth(y - j);
  const a = at(i, j) + (at(i + 1, j) - at(i, j)) * sx;
  const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
  return a + (b - a) * sy;
}

/** Borde irregular según el ángulo: senos de frecuencia entera, así cierra sin costura. */
export const wobble = (th, amp) => amp * (0.028 * Math.sin(3 * th + 1.3) + 0.016 * Math.sin(5 * th + 0.4) + 0.009 * Math.sin(11 * th + 2.1));

/** 0 antes de a, 1 después de b, lineal en el medio. */
export const ramp = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
