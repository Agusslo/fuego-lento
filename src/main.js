import gsap from 'gsap';
import config from './config.js';
import { PIZZAS, SIZES, CATEGORIES, HERO, pizzaPrice, pizzaLine, itemLine, variants, addLine, subtotal, shipping, applySheet } from './menu.js';
import { esc, money, tagsHtml, tagList, sizePills, cartaHtml, builderHtml, variantPills, CAPA_NAMES } from './render.js';
import { openStatus, openLabel, opensAt } from './hours.js';
import { loadSheet } from './sheet.js';
import { orderText, whatsappUrl } from './order.js';
import { createTitle, flyToCart } from './effects.js';
import { setupSmooth } from './smooth.js';
import { setupMarquee } from './marquee.js';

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

let three = null, qty = 1, cart = [];
// El pedido que se está armando. cat: qué se arma (HERO: la pizza o una categoría con 3D).
// Pizza: índices de cada mitad y del tamaño. Resto: ítem, forma (k: 'u', 'd' o tamaño), aderezos y extras elegidos
const pick = { cat: 0, a: 0, b: 1, half: false, size: +$('[name=size]:checked').value, it: 0, k: 'u', ad: [], ex: [] };
const hero = () => HERO[pick.cat];
const isPizza = () => hero().kind === 'pizza';
// foto de carga: una por pizza y una por modelo (la del primer ítem); la usa también la animación al carrito
const posterUrl = () => `${import.meta.env.BASE_URL}posters/${isPizza() ? pick.a : hero().kind}.webp`;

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
// Lo que se está armando de la carta: lo mismo que va al carrito y lo que dibuja su modelo 3D
const itemOrder = () => {
  const cat = hero().cat;
  return { cat, it: cat.items[pick.it], k: pick.k, qty, aderezos: pick.ad.map((i) => cat.aderezos[i]), extras: pick.ex.map((i) => cat.extras[i]) };
};
const show3d = (animate) => three?.show(hero().kind, isPizza() ? pizzaOrder() : itemOrder(), animate && anim);
// El 3D arranca apenas termina el primer pintado (doble rAF; stage.js y la pizza ya vienen pedidos con modulepreload)
// y se arma de a pasos (stage.js)
const painted = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
if (hasWebGL2) {
  painted().then(() => import('./stage.js')).then(({ createStage }) => {
    three = createStage({ canvas, stage, motion: anim, first: { kind: hero().kind, order: isPizza() ? pizzaOrder() : itemOrder() } });
    if (!three) return;
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('posters')) import('./posters-dev.js').then((m) => m.makePosters(three, PIZZAS, SIZES[0]));
    // Ya en pantalla, el resto de los modelos se arma en momentos libres, en el orden del selector.
    // Pasar el mouse, tocar o enfocar una categoría la adelanta en la cola.
    // Precarga de las otras comidas con la primera señal de vida (mover el mouse, tocar, scrollear, tecla), antes que
    // cualquier clic. No apenas carga: armar las cuatro son varios segundos de CPU en un celu y competirían con la carga.
    const LIFE = ['pointermove', 'touchstart', 'scroll', 'wheel', 'keydown'];
    const preload = () => { LIFE.forEach((ev) => removeEventListener(ev, preload)); three.preloadAll(HERO.map((h) => h.kind)); };
    three.loaded.then(() => {
      reveal3d();
      LIFE.forEach((ev) => addEventListener(ev, preload, { passive: true }));
    });
    const ahead = (e) => { const i = e.target.closest('label')?.querySelector('input')?.value; if (i != null) three.prioritize(HERO[+i].kind); };
    for (const ev of ['pointerover', 'pointerdown', 'focusin']) $('#pc').addEventListener(ev, ahead, { passive: true });
  }).catch((err) => console.error('Sin 3D: queda la foto', err));
}
$('#rotL').onclick = () => three?.nudge(-1);
$('#rotR').onclick = () => three?.nudge(1);

// --- Panel "Armá tu pizza" (o empanadas, pancho…)
const line = () => (isPizza() ? pizzaLine(PIZZAS[pick.a], pick.half ? PIZZAS[pick.b] : null, sizeOf()) : itemLine(hero().cat, itemOrder().it, itemOrder()));
const price = () => line().p;
const sizeOk = (i) => Boolean(pizzaPrice(PIZZAS[pick.a], pick.half ? PIZZAS[pick.b] : null, SIZES[i].id)) && (!pick.half || SIZES[i].mitades);
function upPrice() {
  $('#q').value = qty;
  $('#add').textContent = 'Agregar ' + money(price() * qty);
  $('#sizeName').textContent = isPizza() ? sizeOf().nombre : variantName();
  $('#price').textContent = money(price());
}
function variantName() {
  const o = itemOrder(), vs = variants(o.cat, o.it);
  return vs.length > 1 ? vs.find((v) => v.k === o.k).nombre : '';
}
// Textos del hero; con mitad y mitad, los dos nombres y los toppings de las dos
function setCopy() {
  if (!isPizza()) { setItemCopy(); return; }
  const a = PIZZAS[pick.a], b = PIZZAS[pick.b], half = pick.half && a !== b;
  const name = half ? `${a.nombre} y ${b.nombre}` : a.nombre;
  title.set(name);
  if (anim) title.reveal();
  $('#desc').textContent = half ? `Mitad y mitad. ${a.nombre}: ${a.descripcion.split('.')[0].toLowerCase()}. ${b.nombre}: ${b.descripcion.split('.')[0].toLowerCase()}.` : a.descripcion;
  $('#tags').innerHTML = tagsHtml({ toppings: half ? [...new Set([...a.toppings, ...b.toppings])] : a.toppings });
  $('#tags').hidden = false;
  $('#mName').textContent = name;
  $('#live').textContent = `${name}, ${sizeOf().nombre} ${money(price())}`;
}
// Ítem de la carta: los tags son lo que lleva (capas de la hamburguesa, aderezos, extras, cheddar)
function setItemCopy() {
  const o = itemOrder(), it = o.it;
  title.set(it.nombre);
  if (anim) title.reveal();
  $('#desc').textContent = it.descripcion ?? o.cat.nota ?? '';
  const tags = [...new Set([...(it.capas ?? []).map((k) => CAPA_NAMES[k]), ...(it.cheddar ? ['Cheddar'] : []), ...o.aderezos.map((x) => x.nombre), ...o.extras.map((x) => x.nombre)])];
  $('#tags').innerHTML = tagList(tags);
  $('#tags').hidden = !tags.length;
  $('#mName').textContent = it.nombre;
  $('#live').textContent = `${it.nombre}, ${variantName()} ${money(price())}`;
}
// Cambió el gusto o el modo: los tamaños que no se venden quedan deshabilitados y, si el elegido era uno, pasa al primero que sí
function onPizzaChange() {
  if (!sizeOk(pick.size)) pick.size = SIZES.findIndex((_, i) => sizeOk(i));
  $('#ps').innerHTML = sizePills(PIZZAS[pick.a], PIZZAS[pick.b], pick.half, pick.size);
  $('#fsB').hidden = !pick.half;
  $('#legA').textContent = pick.half ? 'Una mitad' : 'Gusto';
  if (!three?.ready) poster.src = posterUrl();
  upPrice();
  setCopy();
  show3d(true);
}
// Cambió qué se arma: el panel muestra sus opciones (gusto, forma, aderezos, extras) y el 3D cambia de modelo
const PIZZA_TITLE = $('#armarT').textContent;
function selectKind(i, item = null) {
  pick.cat = i;
  const h = hero(), pizza = !h.cat;
  $('#pc').querySelector(`[value="${i}"]`).checked = true;
  $('#pizzaF').hidden = $('#halfSw').hidden = !pizza;
  $('#itemF').hidden = pizza;
  $('#armarT').textContent = pizza ? PIZZA_TITLE : h.cat.armar;
  qty = 1;
  if (pizza) { onPizzaChange(); return; }
  pick.it = item ?? Math.max(0, h.cat.items.findIndex((x) => !x.sinStock));
  pick.k = variants(h.cat, h.cat.items[pick.it])[0].k;
  pick.ad = [];
  pick.ex = [];
  $('#itemF').innerHTML = builderHtml(h.cat, pick);
  onItemChange();
}
function onItemChange() {
  if (!three?.ready) poster.src = posterUrl();
  upPrice();
  setItemCopy();
  show3d(true);
}
const checked = (name) => [...cfg.querySelectorAll(`[name=${name}]:checked`)].map((x) => +x.value);
cfg.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'cat') { selectKind(+t.value); return; }
  if (!isPizza()) {
    const cat = hero().cat;
    if (t.name === 'it') {
      pick.it = +t.value;
      const vs = variants(cat, cat.items[pick.it]);
      if (!vs.some((v) => v.k === pick.k)) pick.k = vs[0].k;
      const pk = $('#pk');
      if (pk) pk.innerHTML = variantPills(cat, cat.items[pick.it], pick.k);
    }
    if (t.name === 'k') pick.k = t.value;
    if (t.name === 'ad' || t.name === 'ex') pick[t.name] = checked(t.name);
    onItemChange();
    return;
  }
  if (t.name === 'a' || t.name === 'b') pick[t.name] = +t.value;
  if (t.name === 'half') {
    pick.half = t.checked;
    // la otra mitad arranca distinta de la primera
    if (pick.half && pick.b === pick.a) { pick.b = (pick.a + 1) % PIZZAS.length; $(`[name=b][value="${pick.b}"]`).checked = true; }
  }
  if (t.name === 'size') { pick.size = +t.value; upPrice(); $('#live').textContent = `${sizeOf().nombre} ${money(price())}`; show3d(true); return; }
  onPizzaChange();
});
// las empanadas sueltas se ven de a una en 3D: la cantidad también cambia el modelo
const setQty = (n) => { qty = n; upPrice(); if (hero().kind === 'empanada' && pick.k === 'u') show3d(true); };
$('#minus').onclick = () => setQty(Math.max(1, qty - 1));
$('#plus').onclick = () => setQty(Math.min(20, qty + 1));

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
  addToCart(line(), qty, stage, posterUrl());
  setQty(1);
  $('#live').textContent = 'Agregado al pedido';
});
$('#mAdd').onclick = () => cfg.requestSubmit();

// La carta: "Armala" lleva la pizza al 3D; el resto se agrega directo
$('#cats').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const toHero = (input) => {
    lenis ? lenis.scrollTo(0) : scrollTo({ top: 0, behavior: anim ? 'smooth' : 'auto' });
    input.focus({ preventScroll: true });
  };
  if (b.dataset.arm) {
    selectKind(HERO.findIndex((h) => h.cat === CATEGORIES[+b.dataset.arm]), +b.dataset.i);
    toHero($(`[name=it][value="${b.dataset.i}"]`));
    return;
  }
  if (b.dataset.pizza) {
    if (!isPizza()) selectKind(0);
    const input = $(`[name=a][value="${b.dataset.pizza}"]`);
    input.checked = true;
    if (pick.half) { $('#half').checked = false; pick.half = false; }
    pick.a = +b.dataset.pizza;
    onPizzaChange();
    toHero(input);
    return;
  }
  const cat = CATEGORIES[+b.dataset.c], it = cat.items[+b.dataset.i];
  addToCart(itemLine(cat, it, { k: b.dataset.k }), 1, b, null);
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
    selectKind(pick.cat, isPizza() ? null : pick.it);
  }).catch((err) => console.warn('No se pudo leer la planilla: quedan los precios de config.js.', err));
}

syncForm();
title.set(PIZZAS[pick.a].nombre);
