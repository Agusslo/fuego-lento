import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const BASE_SPEED = 28; // segundos por vuelta
const BOOST = 260; // velocidad de scroll (px/s) que duplica el marquee

/** Marquee infinito: se acelera con el scroll, cambia de sentido al subir y se pausa fuera de pantalla. */
export function setupMarquee(el, motion) {
  const track = el.querySelector('.mq-track');
  track.append(track.firstElementChild.cloneNode(true)); // dos copias: al llegar a -50% vuelve sin salto
  if (!motion) return;
  const loop = gsap.to(track, { xPercent: -50, duration: BASE_SPEED, ease: 'none', repeat: -1, paused: true });
  loop.totalTime(BASE_SPEED * 1000); // lejos del cero: al subir puede andar para atrás sin frenarse
  let dir = 1;
  ScrollTrigger.create({
    trigger: el,
    start: 'top bottom',
    end: 'bottom top',
    onToggle: (st) => (st.isActive ? loop.play() : loop.pause()),
    onUpdate: (st) => {
      dir = st.direction;
      const boost = 1 + Math.abs(st.getVelocity()) / BOOST;
      gsap.to(loop, { timeScale: dir * boost, duration: 0.2, overwrite: true, onComplete: () => gsap.to(loop, { timeScale: dir, duration: 0.9, ease: 'power2.out' }) });
    },
  });
}
