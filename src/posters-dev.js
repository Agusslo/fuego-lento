import config from './config.js';
import { faviconSvg } from './render.js';
import { POSTER_W, POSTER_H } from './stage.js';
import { HERO, variants } from './menu.js';

const toBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
const loadImage = (src) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => rej(new Error('No se pudo dibujar ' + src.slice(0, 40)));
  img.src = src;
});
const canvasBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));

// Favicon de config.js pasado a PNG (el .ico de 32 px y el ícono de iOS de 180 px)
async function iconPng(size, square) {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  c.getContext('2d').drawImage(await loadImage('data:image/svg+xml,' + encodeURIComponent(faviconSvg(undefined, undefined, square))), 0, 0, size, size);
  return canvasBlob(c, 'image/png');
}

// Imagen al compartir el link (1200×630): fondo de carbón con brillo de brasa, la pizza y el nombre del local
async function shareJpg(poster) {
  const W = 1200, H = 630, { carbon, crema, ambar } = config.colores;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d');
  await document.fonts.ready;
  x.fillStyle = carbon;
  x.fillRect(0, 0, W, H);
  const g = x.createRadialGradient(W * 0.7, H * 0.55, 0, W * 0.7, H * 0.55, W * 0.45);
  g.addColorStop(0, 'rgba(242,110,40,.55)');
  g.addColorStop(1, 'rgba(242,110,40,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const img = await loadImage(URL.createObjectURL(poster)), pw = 720, ph = pw * POSTER_H / POSTER_W;
  x.drawImage(img, W - pw + 40, (H - ph) / 2 + 20, pw, ph);
  x.fillStyle = crema;
  x.font = 'italic 900 96px Fraunces, Georgia, serif';
  x.textBaseline = 'alphabetic';
  const words = config.logo.texto.split(' ');
  words.forEach((w, i) => x.fillText(w, 64, 200 + i * 96, 520));
  x.fillStyle = ambar;
  x.font = '600 30px "Bricolage Grotesque", system-ui, sans-serif';
  x.fillText(config.textos.bajada, 66, 200 + words.length * 96 + 20, 520);
  return canvasBlob(c, 'image/jpeg', 0.88);
}

// Solo en dev (http://localhost:5173/?posters): captura cada pizza entera y cada modelo de la carta tal como aparece
// al elegirlo (primer ítem con stock, sin aderezos ni extras), y genera favicon.ico, apple-touch-icon.png y share.jpg;
// vite.config.js los guarda en public/
export async function makePosters(three, pizzas, size) {
  await three.loaded;
  const posters = [], named = {};
  for (const p of pizzas) posters.push(await three.snapshot('pizza', { a: p, b: null, size }, POSTER_W, POSTER_H));
  for (const { kind, cat } of HERO.filter((h) => h.cat)) {
    const it = cat.items.find((x) => !x.sinStock) ?? cat.items[0];
    named[kind] = await toBase64(await three.snapshot(kind, { cat, it, k: variants(cat, it)[0].k, qty: 1, aderezos: [], extras: [] }, POSTER_W, POSTER_H));
  }
  const body = {
    named,
    posters: await Promise.all(posters.map(toBase64)),
    icon32: await toBase64(await iconPng(32, false)),
    icon180: await toBase64(await iconPng(180, true)),
    share: await toBase64(await shareJpg(posters[0])),
  };
  const res = await fetch('/__posters', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`No se pudieron guardar las imágenes: ${res.status} ${await res.text()}`);
  document.title = 'Posters listos';
}
