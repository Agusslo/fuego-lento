import config from './config.js';
import { PIZZAS, SIZES, CATEGORIES, HERO, pizzaPrice, variants } from './menu.js';
import { openingHoursLd } from './hours.js';

// Marcado a partir de config.js. Lo usan main.js (al cambiar de pizza o al leer la planilla) y vite.config.js,
// que lo pre-renderiza en index.html: así al recargar no aparece nada de golpe.

/** Texto de config.js listo para meter en HTML (también dentro de atributos). */
export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
export const money = (n) => config.moneda.simbolo + n.toLocaleString(config.moneda.idioma);
const C = config.colores;

export const TOPPING_NAMES = { salsa: 'Salsa de tomate', muzzarella: 'Muzzarella', aceitunas: 'Aceitunas', jamon: 'Jamón', crudo: 'Jamón crudo', morron: 'Morrón', cebolla: 'Cebolla', rucula: 'Rúcula', tomate: 'Tomate' };
export const CAPA_NAMES = { carne: 'Carne', queso: 'Queso', lechuga: 'Lechuga', tomate: 'Tomate', cebolla: 'Cebolla', panceta: 'Panceta', papaspay: 'Papas pay' };
export const tagsHtml = (p) => tagList(p.toppings.map((t) => TOPPING_NAMES[t]));
export const tagList = (names) => names.map((n) => `<li>${esc(n)}</li>`).join('');

// Pills del panel "Armá tu pizza". Los tamaños y precios los actualiza main.js según las pizzas elegidas
const pizzaPills = (name, cur) => PIZZAS.map((p, i) => `<label><input type="radio" name="${name}" value="${i}"${i === cur ? ' checked' : ''}${p.sinStock ? ' disabled' : ''}><span>${esc(p.nombre)}</span></label>`).join('');
export const sizePills = (a, b, half, cur) => SIZES.map((s, i) => {
  const price = pizzaPrice(a, half ? b : null, s.id), off = !price || (half && !s.mitades);
  return `<label><input type="radio" name="size" value="${i}"${off ? ' disabled' : ''}${i === cur ? ' checked' : ''}><span><b>${esc(s.nombre)}</b><small>${off ? 'No hay' : money(price)}</small></span></label>`;
}).join('');

// Selector del hero (pizza y las categorías con 3D) y el armado de un ítem de la carta: gusto, forma
// (unidad, docena o tamaño), aderezos sin cargo y extras. sel: { it, k, ad, ex } (ad y ex: índices elegidos)
export const kindPills = (cur) => HERO.map((h, i) => `<label><input type="radio" name="cat" value="${i}"${i === cur ? ' checked' : ''}><span>${esc(h.nombre)}</span></label>`).join('');
export const variantPills = (cat, it, k) => variants(cat, it).map((v) => `<label><input type="radio" name="k" value="${esc(v.k)}"${v.k === k ? ' checked' : ''}><span><b>${esc(v.nombre)}</b><small>${money(v.p)}</small></span></label>`).join('');
const checks = (name, list, on, extra) => list.map((x, i) => `<label><input type="checkbox" name="${name}" value="${i}"${on.includes(i) ? ' checked' : ''}><span>${esc(x.nombre)}${extra(x)}</span></label>`).join('');
export function builderHtml(cat, sel) {
  const it = cat.items[sel.it], vs = variants(cat, it);
  return `<fieldset><legend>Gusto</legend><div class="pills" id="pi">${cat.items.map((x, i) => `<label><input type="radio" name="it" value="${i}"${i === sel.it ? ' checked' : ''}${x.sinStock ? ' disabled' : ''}><span>${esc(x.nombre)}</span></label>`).join('')}</div></fieldset>`
    + (cat.tamanos || vs.length > 1 ? `<fieldset><legend>${cat.tamanos ? 'Tamaño' : 'Cantidad'}</legend><div class="pills sizes" id="pk">${variantPills(cat, it, sel.k)}</div></fieldset>` : '')
    + (cat.aderezos ? `<fieldset><legend>Aderezos <small>sin cargo</small></legend><div class="pills">${checks('ad', cat.aderezos, sel.ad, () => '')}</div></fieldset>` : '')
    + (cat.extras ? `<fieldset><legend>Extras</legend><div class="pills">${checks('ex', cat.extras, sel.ex, (e) => ` <small>+${money(e.precio)}</small>`)}</div></fieldset>` : '');
}

// --- La carta: pizzas (botón "Armala" que la lleva al 3D) y el resto por categorías

const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const OUT = '<span class="out">Sin stock</span>';
const pizzaItem = (p, i) => `<li class="item${p.sinStock ? ' is-out' : ''}"><div class="it"><h4>${esc(p.nombre)}</h4><p>${esc(p.descripcion)}</p>`
  + `<p class="sz">${SIZES.filter((s) => p.precios[s.id]).map((s) => `${esc(s.nombre)} <b>${money(p.precios[s.id])}</b>`).join('<i aria-hidden="true"> · </i>')}</p></div>`
  + `<div class="acts">${p.sinStock ? OUT : `<button class="btn" type="button" data-pizza="${i}">Armala<span class="sr"> la ${esc(p.nombre)}</span></button>`}</div></li>`;
// el nombre del producto va oculto dentro del botón: el lector de pantalla dice "Docena $17.000 de Carne cortada a cuchillo"
const addBtn = (it, c, i, v, label) => `<button class="btn" type="button" data-c="${c}" data-i="${i}" data-k="${esc(v.k)}">${esc(label)} <b>${money(v.p)}</b><span class="sr"> de ${esc(it.nombre)}</span></button>`;
// con aderezos o extras se arma en el hero ("Armar" lo lleva al 3D); si no, se agrega directo en cada forma que se vende
function item(cat, it, c, i) {
  const vs = variants(cat, it), arm = cat.modelo && (cat.aderezos || cat.extras);
  const acts = it.sinStock ? OUT
    : arm ? `<button class="btn" type="button" data-arm="${c}" data-i="${i}">Armar<span class="sr"> ${esc(it.nombre)}</span></button>`
      : vs.map((v) => addBtn(it, c, i, v, vs.length === 1 && v.k === 'u' ? 'Agregar' : v.nombre)).join('');
  return `<li class="item${it.sinStock ? ' is-out' : ''}"><div class="it"><h4>${esc(it.nombre)}</h4>${it.descripcion ? `<p>${esc(it.descripcion)}</p>` : ''}`
    + `${arm ? `<p class="sz"><b>${money(vs[0].p)}</b></p>` : ''}</div><div class="acts">${acts}</div></li>`;
}
const catSection = (id, title, note, items) => `<section class="cat" id="${id}" aria-labelledby="${id}-t"><h3 id="${id}-t">${esc(title)}</h3>${note ? `<p class="cat-note">${esc(note)}</p>` : ''}<ul class="items">${items}</ul></section>`;
const CATS = [['cat-pizzas', 'Pizzas'], ...CATEGORIES.map((c) => ['cat-' + slug(c.categoria), c.categoria])];
export const catNavHtml = () => CATS.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('');
export const cartaHtml = () => catSection(CATS[0][0], 'Pizzas', 'Grande, chica, media o porción. Mitad y mitad en grande y chica: se cobra la mitad más cara.', PIZZAS.map(pizzaItem).join(''))
  + CATEGORIES.map((c, ci) => catSection(CATS[ci + 1][0], c.categoria, c.nota, c.items.map((it, i) => item(c, it, ci, i)).join(''))).join('');

// --- Marca: logo, favicon y manifiesto

const icon = (attrs) => config.logo.icono.replace(/^<svg/, `<svg ${attrs}`);
const logoHtml = () => (config.logo.icono ? icon('aria-hidden="true"') : '') + `<span>${esc(config.logo.texto)}</span>`;

/**
 * Favicon: círculo de color con el dibujo del logo encima (`ink`). Con `square` es el ícono de iOS:
 * fondo lleno (las transparencias salen negras) y el dibujo más chico porque iOS redondea las esquinas.
 */
export function faviconSvg(fill = C.brasa, ink = C.crema, square = false) {
  const art = config.logo.favicon
    ? `<g color="${ink}">${config.logo.favicon}</g>`
    : config.logo.icono
      ? icon(`x="5" y="5" width="22" height="22" color="${ink}"`)
      : `<text x="16" y="22.5" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="20" fill="${ink}">${esc([...config.logo.texto][0].toUpperCase())}</text>`;
  const shape = square ? `<rect width="32" height="32" fill="${fill}"/>` : `<circle cx="16" cy="16" r="16" fill="${fill}"/>`;
  const body = square ? `<g transform="translate(16 16) scale(.78) translate(-16 -16)">${art}</g>` : art;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${shape}${body}</svg>`;
}

export const manifest = () => JSON.stringify({
  name: config.nombre,
  short_name: config.logo.texto,
  icons: [
    { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' },
    { src: 'apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  ],
  theme_color: C.carbon,
  background_color: C.carbon,
}, null, 2);

// Etiquetas para buscadores y para la vista previa al compartir el link (WhatsApp, redes)
function headHtml() {
  const t = esc(config.nombre), d = esc(config.descripcion);
  const tags = [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}">`,
    `<meta name="theme-color" content="${C.carbon}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${t}">`,
    `<meta property="og:description" content="${d}">`,
    `<meta property="og:image" content="${esc(config.url)}share.jpg">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
  ];
  if (config.url) tags.push(`<meta property="og:url" content="${esc(config.url)}">`);
  // < escapado: ningún texto de config.js puede cerrar el <script>
  tags.push(`<script type="application/ld+json">${JSON.stringify(restaurantLd()).replace(/</g, '\\u003c')}</script>`);
  const { goatcounter, cloudflare } = config.analytics;
  if (goatcounter) tags.push(`<script data-goatcounter="https://${esc(goatcounter)}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>`);
  if (cloudflare) tags.push(`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${esc(cloudflare)}"}'></script>`);
  return tags.join('\n');
}

// Datos estructurados para buscadores (schema.org): nombre, dirección, horarios, carta y teléfono (el de WhatsApp)
export function restaurantLd() {
  const ld = { '@context': 'https://schema.org', '@type': 'Restaurant', name: config.nombre, description: config.descripcion, servesCuisine: ['Pizza', 'Empanadas'], acceptsReservations: false };
  if (config.url) Object.assign(ld, { url: config.url, image: config.url + 'share.jpg', hasMenu: config.url + '#carta' });
  if (config.direccion) ld.address = config.direccion;
  if (config.whatsapp) ld.telephone = '+' + config.whatsapp;
  if (config.apertura.length) ld.openingHoursSpecification = openingHoursLd(config.apertura);
  return ld;
}

const marquee = () => config.textos.marquesina.map(esc).join(' <i>✦</i> ') + ' <i>✦</i> ';
const address = () => (config.direccion
  ? `<p class="dir">${esc(config.direccion)} <a class="go" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(config.direccion)}" target="_blank" rel="noopener">Cómo llegar</a></p>`
  : '');
// Opciones del paso final del pedido; con una sola, ya viene elegida
const radios = (name, opts) => opts.map((o, i) => `<label><input type="radio" name="${name}" value="${esc(o)}"${i ? '' : ' required'}${opts.length === 1 ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('');
const socials = () => config.redes.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.nombre)}</a>`).join('');

/** Piezas que reemplazan los comentarios <!--clave--> de index.html, con la primera pizza elegida. */
export function prerender() {
  const p = PIZZAS[0], c = config, pe = c.pedido;
  const s0 = Math.max(0, SIZES.findIndex((s) => p.precios[s.id])), price = money(p.precios[SIZES[s0].id]);
  return {
    head: headHtml(),
    // va en el style de <html>: gana sobre los valores por defecto de styles.css sin importar el orden
    vars: `--carbon:${C.carbon};--crema:${C.crema};--brasa:${C.brasa};--ambar:${C.ambar}`,
    logo: logoHtml(),
    logoLabel: esc(`${c.logo.texto}, inicio`),
    footLabel: esc(`${c.logo.texto}, volver arriba`),
    footMark: esc(c.logo.texto),
    bajada: esc(c.textos.bajada),
    name: esc(p.nombre),
    desc: esc(p.descripcion),
    tags: tagsHtml(p),
    sizeName: esc(SIZES[s0].nombre),
    price,
    note: c.demo ? '<p class="note">Precios, carta y horarios de ejemplo.</p>' : '',
    kinds: kindPills(0),
    pillsA: pizzaPills('a', 0),
    pillsB: pizzaPills('b', 1),
    sizes: sizePills(p, null, false, s0),
    add: 'Agregar ' + price,
    marquee: marquee(),
    cartaTitle: esc(c.textos.carta.titulo),
    cartaIntro: esc(c.textos.carta.bajada),
    catNav: catNavHtml(),
    carta: cartaHtml(),
    localTitle: esc(c.textos.local.titulo),
    localText: c.textos.local.parrafos.map((t) => `<p>${esc(t)}</p>`).join('') + address(),
    hours: c.horarios.map(([k, v]) => `<li>${esc(k)} <b>${esc(v)}</b></li>`).join(''),
    foot: esc(c.textos.pie),
    socials: socials(),
    demo: c.demo ? '<p class="foot-demo">Sitio de demostración: el local, los precios y los horarios son inventados.</p>' : '',
    entregas: radios('entrega', [pe.retiro, pe.delivery, pe.salon].filter(Boolean)),
    pagos: radios('pago', pe.pagos),
    envio: pe.delivery && pe.envio ? `${esc(pe.delivery)}: ${money(pe.envio)}` : '',
  };
}
