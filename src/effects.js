import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(SplitText);

const visibleRect = (el) => {
  const r = el?.getBoundingClientRect();
  return r && r.width > 0 && r.bottom > 0 && r.top < innerHeight ? r : null;
};

/** Título partido en letras para el reveal; el lector de pantalla sigue leyendo la palabra entera. */
export function createTitle(el, motion) {
  let split = null;
  return {
    set(text) {
      split?.revert();
      el.textContent = text;
      split = motion ? SplitText.create(el, { type: 'words,chars', aria: 'auto' }) : null;
    },
    reveal() {
      if (!split) return gsap.timeline();
      return gsap.from(split.chars, { yPercent: 60, rotateX: -70, opacity: 0, transformOrigin: '50% 100%', stagger: 0.022, duration: 0.5, ease: 'back.out(1.7)' });
    },
  };
}

/** Una mini pizza (el poster) vuela en arco hasta el botón del pedido; después el contador hace pop. Sin `src`, solo el pop. */
export function flyToCart({ from, to, badge, src }) {
  const a = visibleRect(from), target = to.getBoundingClientRect();
  const pop = () => {
    gsap.fromTo(badge, { scale: 1.8 }, { scale: 1, duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    gsap.fromTo(to, { scale: 1.08 }, { scale: 1, duration: 0.4, ease: 'back.out(3)' });
  };
  if (!a || !src) { pop(); return Promise.resolve(); }
  const w = Math.min(a.width * 0.5, 220), h = w * 0.8;
  const img = Object.assign(new Image(), { src, alt: '', className: 'fly' });
  Object.assign(img.style, { width: w + 'px', height: h + 'px', left: a.left + a.width / 2 - w / 2 + 'px', top: a.top + a.height / 2 - h / 2 + 'px' });
  document.body.append(img);
  const dx = target.left + target.width / 2 - (a.left + a.width / 2);
  const dy = target.top + target.height / 2 - (a.top + a.height / 2);
  return new Promise((done) => {
    gsap.timeline({ onComplete: () => { img.remove(); pop(); done(); } })
      .to(img, { x: dx, duration: 0.75, ease: 'power1.inOut' }, 0)
      .to(img, { y: dy, duration: 0.75, ease: 'back.in(1.6)' }, 0) // x e y con distinta curva: arco
      .to(img, { scale: 0.14, rotation: 200, duration: 0.75, ease: 'power2.in' }, 0)
      .to(img, { opacity: 0, duration: 0.12 }, 0.63);
  });
}
