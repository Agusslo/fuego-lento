import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

/**
 * Scroll suave con la rueda del mouse (en pantallas táctiles queda el scroll nativo).
 * Lenis avanza en el mismo tick de GSAP, así ScrollTrigger y el 3D leen la misma posición.
 * Devuelve null con movimiento reducido.
 */
export function setupSmooth(motion) {
  if (!motion) return null;
  // lerp 0,14 (Lenis trae 0,1): suave pero sin quedar flotando; la rueda y el touchpad responden enseguida
  const lenis = new Lenis({ autoRaf: false, anchors: true, lerp: 0.14, wheelMultiplier: 1, touchMultiplier: 1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  return lenis;
}
