import gsap from 'gsap';
import config from './config.js';
import { PIZZAS, SIZES, CATEGORIES, pizzaPrice, pizzaLine, addLine, subtotal, shipping, applySheet } from './menu.js';
import { esc, money, tagsHtml, sizePills, cartaHtml } from './render.js';
import { openStatus, openLabel, opensAt } from './hours.js';
import { loadSheet } from './sheet.js';
import { orderText, whatsappUrl } from './order.js';
import { createTitle, flyToCart } from './effects.js';
import { setupSmooth } from './smooth.js';
import { setupMarquee } from './marquee.js';
import { idle } from './anim.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
// ?motion fuerza las animaciones para probarlas aunque el sistema pida movimiento reducido
const anim = !(matchMedia('(prefers-reduced-motion: reduce)').matches && !new URLSearchParams(location.search).has('motion'));
const root = document.documentElement;
root.classList.toggle('calm', !anim);
const stage = $('#stage'), canvas = $('#gl'), poster = $('#poster'), posterWrap = $('#posterWrap');
const cfg = $('#cfg'), order = $('#order'), dialog = $('#cart');
const title = createTitle($('#name'), anim);
const lenis = setupSmooth(anim);
$$('.marquee').forEach((el) => setupMarquee(el, anim));

const posterUrl = (i) => `${import.meta.env.BASE_URL}posters/${i}.webp`;
let three = null, qty = 1, cart = [];
// El pedido que se está armando: índices de las pizzas de cada mitad y del tamaño
const pick = { a: 0, b: 1, half: false, size: +$('[name=size]:checked').value };

// --- 3D: se pide después del primer pintado; hasta que está listo se ve el poster (ya viene en el HTML)
function reveal3d() {
  const done = () => { posterWrap.hidden = true; root.classList.add('has3d'); };
  if (!anim) { gsap.set(canvas, { opacity: 1 }); done(); return; }
  gsap.timeline({ onComplete: done })
    .to(canvas, { opacity: 1, duration: 0.5, ease: 'power1.inOut' })
    .to(posterWrap, { opacity: 0, duration: 0.25 }, '-=0.2');
}
const hasWebGL2 = (() => {
  try { return Boolean(document.createElement('canvas').getContext('webgl2')); } catch { return false; }
})();
const sizeOf = () => SIZES[pick.size];
const pizzaOrder = () => ({ a: PIZZAS[pick.a], b: pick.half ? PIZZAS[pick.b] : null, size: sizeOf() });
const show3d = (animate) => three?.show('pizza', pizzaOrder(), animate && anim);
// El 3D arranca en un momento libre después del primer pintado y se arma de a pasos (stage.js)
if (hasWebGL2) {
  idle().then(() => import('./stage.js')).then(({ createStage }) => {
    three = createStage({ canvas, stage, motion: anim, first: { kind: 'pizza', order: pizzaOrder() } });
    if (!three) return;
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('posters')) import('./posters-dev.js').then((m) => m.makePosters(three, PIZZAS, SIZES[0]));
    three.loaded.then(reveal3d);
  }).catch((err) => console.error('Sin 3D: queda la foto', err));
}
$('#rotL').onclick = () => three?.nudge(-1);
$('#rotR').onclick = () => three?.nudge(1);

// --- Panel "Armá tu pizza"
const price = () => pizzaPrice(PIZZAS[pick.a], pick.half ? PIZZAS[pick.b] : null, sizeOf().id);
const sizeOk = (i) => Boolean(pizzaPrice(PIZZAS[pick.a], pick.half ? PIZZAS[pick.b] : null, SIZES[i].id)) && (!pick.half || SIZES[i].mitades);
function upPrice() {
  $('#q').value = qty;
  $('#add').textContent = 'Agregar ' + money(price() * qty);
  $('#sizeName').textContent = sizeOf().nombre;
  $('#price').textContent = money(price());
}
// Textos del hero; con mitad y mitad, los dos nombres y los toppings de las dos
function setCopy() {
  const a = PIZZAS[pick.a], b = PIZZAS[pick.b], half = pick.half && a !== b;
  const name = half ? `${a.nombre} y ${b.nombre}` : a.nombre;
  title.set(name);
  if (anim) title.reveal();
  $('#desc').textContent = half ? `Mitad y mitad. ${a.nombre}: ${a.descripcion.split('.')[0].toLowerCase()}. ${b.nombre}: ${b.descripcion.split('.')[0].toLowerCase()}.` : a.descripcion;
  $('#tags').innerHTML = tagsHtml({ toppings: half ? [...new Set([...a.toppings, ...b.toppings])] : a.toppings });
  $('#mName').textContent = name;
  $('#live').textContent = `${name}, ${sizeOf().nombre} ${money(price())}`;
}
// Cambió el gusto o el modo: los tamaños que no se venden quedan deshabilitados y, si el elegido era uno, pasa al primero que sí
function onPizzaChange() {
  if (!sizeOk(pick.size)) pick.size = SIZES.findIndex((_, i) => sizeOk(i));
  $('#ps').innerHTML = sizePills(PIZZAS[pick.a], PIZZAS[pick.b], pick.half, pick.size);
  $('#fsB').hidden = !pick.half;
  $('#legA').textContent = pick.half ? 'Una mitad' : 'Gusto';
  if (three?.ready === false || !three) poster.src = posterUrl(pick.a);
  upPrice();
  setCopy();
  show3d(true);
}
cfg.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'a' || t.name === 'b') pick[t.name] = +t.value;
  if (t.name === 'half') {
    pick.half = t.checked;
    // la otra mitad arranca distinta de la primera
    if (pick.half && pick.b === pick.a) { pick.b = (pick.a + 1) % PIZZAS.length; $(`[name=b][value="${pick.b}"]`).checked = true; }
  }
  if (t.name === 'size') { pick.size = +t.value; upPrice(); $('#live').textContent = `${sizeOf().nombre} ${money(price())}`; show3d(true); return; }
  onPizzaChange();
});
$('#minus').onclick = () => { qty = Math.max(1, qty - 1); upPrice(); };
$('#plus').onclick = () => { qty = Math.min(20, qty + 1); upPrice(); };

// --- Carrito
const mobileBar = () => getComputedStyle($('.mbar')).display !== 'none';
function addToCart(line, q, from, src) {
  cart = addLine(cart, line, q);
  const to = mobileBar() ? $('#mCart') : $('#bagBtn'), badge = mobileBar() ? $('#mN') : $('#bagN');
  if (!anim) { renderCart(); return; }
  flyToCart({ from, to, badge, src }).then(renderCart); // el contador se actualiza cuando llega
}
cfg.addEventListener('submit', (e) => {
  e.preventDefault();
  addToCart(pizzaLine(PIZZAS[pick.a], pick.half ? PIZZAS[pick.b] : null, sizeOf()), qty, stage, posterUrl(pick.a));
  qty = 1;
  upPrice();
  $('#live').textContent = 'Agregada al pedido';
});
$('#mAdd').onclick = () => cfg.requestSubmit();

// La carta: "Armala" lleva la pizza al 3D; el resto se agrega directo
$('#cats').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.pizza) {
    const input = $(`[name=a][value="${b.dataset.pizza}"]`);
    input.checked = true;
    if (pick.half) { $('#half').checked = false; pick.half = false; }
    pick.a = +b.dataset.pizza;
    onPizzaChange();
    lenis ? lenis.scrollTo(0) : scrollTo({ top: 0, behavior: anim ? 'smooth' : 'auto' });
    input.focus({ preventScroll: true });
    return;
  }
  const cat = CATEGORIES[+b.dataset.c], it = cat.items[+b.dataset.i], dozen = b.dataset.k === 'd';
  addToCart({ nombre: it.nombre, detalle: cat.categoria + (dozen ? ' · docena' : ''), p: dozen ? it.docena : it.precio }, 1, b, null);
  $('#live').textContent = `${it.nombre} agregado al pedido`;
});

function renderCart() {
  const n = cart.reduce((a, c) => a + c.q, 0), entrega = order.elements.entrega?.value;
  $('#bagN').textContent = $('#mN').textContent = n;
  $('#items').innerHTML = cart.length
    ? cart.map((c, i) => `<li><span><b>${c.q}×</b> ${esc(c.nombre)}</span><small>${esc(c.detalle)} · ${money(c.p * c.q)}</small>`
      + `<span class="qbtns"><button type="button" data-i="${i}" data-d="-1" aria-label="Uno menos de ${esc(c.nombre)}">−</button><button type="button" data-i="${i}" data-d="1" aria-label="Uno más de ${esc(c.nombre)}">+</button></span></li>`).join('')
    : '<li class="empty">Todavía no agregaste nada.</li>';
  $('#total').textContent = money(subtotal(cart));
  $('#total2').textContent = money(subtotal(cart) + shipping(cart, entrega));
  $('#toForm').disabled = !cart.length;
  if (!cart.length) showStep(false, false);
}
$('#items').onclick = (e) => {
  const b = e.target.closest('[data-d]');
  if (!b) return;
  const i = +b.dataset.i;
  cart = cart.map((c, k) => (k === i ? { ...c, q: c.q + +b.dataset.d } : c)).filter((c) => c.q > 0);
  renderCart();
  $(`#items [data-i="${Math.min(i, cart.length - 1)}"][data-d="${b.dataset.d}"]`)?.focus() ?? $('#close').focus();
};

// Paso final: nombre, entrega, dirección (con delivery), horario y pago van en el mensaje de WhatsApp
function showStep(form, focus = true) {
  $('#list').hidden = form;
  order.hidden = !form;
  if (focus) (form ? order.elements.nombre : $('#toForm')).focus();
}
function syncForm() {
  const on = Boolean(config.pedido.delivery) && order.elements.entrega.value === config.pedido.delivery;
  $('#deliv').hidden = !on;
  order.elements.direccion.required = on;
  $('#cash').hidden = !/efectivo/i.test(order.elements.pago.value);
  renderCart();
}
order.addEventListener('change', syncForm);
$('#toForm').onclick = () => showStep(true);
$('#back').onclick = () => showStep(false);
// La ubicación del celu va como link de Google Maps (opcional; si el cliente no la da, alcanza la dirección)
$('#geo').onclick = () => {
  const msg = $('#geoMsg');
  if (!navigator.geolocation) { msg.textContent = 'Tu navegador no comparte la ubicación: escribí la dirección.'; return; }
  msg.textContent = 'Buscando tu ubicación…';
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => { order.elements.ubicacion.value = `${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`; msg.textContent = 'Listo: tu ubicación va en el mensaje.'; },
    () => { msg.textContent = 'No pudimos leer tu ubicación: escribí la dirección.'; },
    { enableHighAccuracy: true, timeout: 10000 },
  );
};
order.addEventListener('submit', (e) => {
  e.preventDefault();
  const cerrado = nowStatus()?.abierto === false;
  if (cart.length) window.open(whatsappUrl(orderText(cart, { ...Object.fromEntries(new FormData(order)), cerrado })), '_blank', 'noopener');
});
// <dialog> modal: el foco queda adentro, Esc lo cierra y la página no se mueve detrás
function openCart() {
  const st = nowStatus(), msg = $('#closedMsg');
  msg.hidden = st?.abierto !== false;
  if (!msg.hidden) msg.textContent = `Estamos cerrados, abrimos ${opensAt(st)}. Podés dejar tu pedido para cuando abramos.`;
  renderCart();
  showStep(false, false);
  dialog.showModal();
  lenis?.stop();
}
dialog.addEventListener('close', () => lenis?.start());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }); // click en el fondo
$('#bagBtn').onclick = $('#mCart').onclick = openCart;
$('#close').onclick = () => dialog.close();

// --- Cartel "Abierto ahora / Cerrado · abre…" con los turnos de config.js, en la hora del local
const nowStatus = () => openStatus(config.apertura, new Date(), config.zonaHoraria, config.cerrado);
function paintOpen() {
  const st = nowStatus(), text = openLabel(st);
  $$('.open').forEach((el) => {
    el.hidden = !text;
    el.classList.toggle('is-open', Boolean(st?.abierto));
    el.lastElementChild.textContent = text;
  });
}
paintOpen();
setInterval(paintOpen, 60_000);

// --- Precios, descripciones y stock de la planilla (si hay): pisan los de config.js por nombre
if (config.cartaCsv) {
  loadSheet(config.cartaCsv).then((rows) => {
    applySheet(rows);
    $('#cats').innerHTML = cartaHtml();
    PIZZAS.forEach((p, i) => $$(`[name=a][value="${i}"], [name=b][value="${i}"]`).forEach((el) => { el.disabled = Boolean(p.sinStock); }));
    onPizzaChange();
  }).catch((err) => console.warn('No se pudo leer la planilla: quedan los precios de config.js.', err));
}

syncForm();
title.set(PIZZAS[pick.a].nombre);
