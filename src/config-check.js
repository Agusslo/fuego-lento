import { TOPPINGS, VIEWS, REPULGUES, CAPAS } from './menu.js';
import { DAY_KEYS } from './hours.js';

// Revisa config.js antes de levantar o construir el sitio (vite.config.js): devuelve la lista de problemas en castellano
const HEX = /^#[0-9a-f]{6}$/i;
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isPrice = (v) => Number.isFinite(v) && v > 0;
const isUrl = (v) => /^https?:\/\/\S+$/.test(v);
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v ?? '');
const isZone = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return isText(tz); } catch { return false; } };
const list = (v) => (Array.isArray(v) ? v : []);

export function checkConfig(c) {
  const errs = [];
  const need = (ok, msg) => { if (!ok) errs.push(msg); };

  need(typeof c.demo === 'boolean', 'demo tiene que ser true o false');
  need(isText(c.nombre), 'falta nombre');
  need(isText(c.descripcion), 'falta descripcion');
  need(c.url === '' || (isUrl(c.url) && c.url.endsWith('/')), 'url tiene que ser una dirección completa terminada en / (o \'\')');
  need(isText(c.logo?.texto), 'falta logo.texto');
  need(!c.logo?.icono || /^<svg[\s>][\s\S]*viewBox=/.test(c.logo.icono), 'logo.icono tiene que ser un <svg> con viewBox (o \'\')');
  ['carbon', 'crema', 'brasa', 'ambar'].forEach((k) => need(HEX.test(c.colores?.[k] ?? ''), `colores.${k} tiene que ser un color tipo #a1b2c3`));
  need(isText(c.moneda?.simbolo) && isText(c.moneda?.idioma), 'moneda necesita simbolo e idioma');
  need(c.whatsapp === '' || /^\d{8,15}$/.test(c.whatsapp), 'whatsapp: solo números con código de país, sin + ni espacios (ej. 5492255123456), o \'\'');
  need(isText(c.saludoWhatsapp), 'falta saludoWhatsapp');
  need(typeof c.direccion === 'string', 'direccion tiene que ser un texto (puede ser \'\')');
  need(Array.isArray(c.redes) && c.redes.every((r) => isText(r.nombre) && isUrl(r.url)), 'redes: cada una con nombre y url completa (https://…)');
  need(Array.isArray(c.horarios) && c.horarios.every((h) => Array.isArray(h) && h.length === 2 && h.every(isText)), 'horarios: cada uno [\'cuándo\', \'horario\']');
  need(Array.isArray(c.apertura), 'apertura tiene que ser una lista (puede ser [])');
  list(c.apertura).forEach((r, i) => {
    need(r.dias === 'todos' || (Array.isArray(r.dias) && r.dias.length > 0 && r.dias.every((d) => DAY_KEYS.includes(d))), `apertura[${i}].dias: 'todos' o lista de ${DAY_KEYS.join(', ')}`);
    need(isTime(r.abre) && isTime(r.cierra), `apertura[${i}]: abre y cierra en formato 'HH:MM' (ej. '20:00')`);
    need(r.meses === undefined || (Array.isArray(r.meses) && r.meses.length > 0 && r.meses.every((m) => Number.isInteger(m) && m >= 1 && m <= 12)), `apertura[${i}].meses: números del 1 al 12`);
  });
  need(Array.isArray(c.cerrado) && c.cerrado.every((d) => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)), 'cerrado: lista de fechas \'MM-DD\' (ej. \'12-25\'), puede ser []');
  need(isZone(c.zonaHoraria), 'zonaHoraria: una zona como \'America/Argentina/Buenos_Aires\'');
  const pe = c.pedido ?? {};
  need(['retiro', 'delivery', 'salon'].every((k) => typeof pe[k] === 'string') && [pe.retiro, pe.delivery, pe.salon].some(isText), 'pedido: retiro, delivery y salon son textos, y al menos uno no vacío');
  need(Number.isFinite(pe.envio) && pe.envio >= 0, 'pedido.envio: costo del delivery en números (0 = sin cargo)');
  need(Array.isArray(pe.pagos) && pe.pagos.length > 0 && pe.pagos.every(isText), 'pedido.pagos: lista de formas de pago');
  need(c.cartaCsv === '' || /^https:\/\/\S+$/.test(c.cartaCsv ?? ''), 'cartaCsv: la dirección https:// de la planilla publicada como CSV, o \'\'');
  need(/^[a-z0-9-]*$/.test(c.analytics?.goatcounter ?? '-'), 'analytics.goatcounter: el código del sitio (letras, números y guiones) o \'\'');
  need(/^([a-f0-9]{32})?$/i.test(c.analytics?.cloudflare ?? '-'), 'analytics.cloudflare: el token de 32 caracteres o \'\'');

  const t = c.textos ?? {};
  need(isText(t.bajada), 'falta textos.bajada');
  need(Array.isArray(t.marquesina) && t.marquesina.length > 0 && t.marquesina.every(isText), 'textos.marquesina: lista de frases');
  need(isText(t.carta?.titulo) && isText(t.carta?.bajada), 'textos.carta necesita titulo y bajada');
  need(isText(t.local?.titulo) && Array.isArray(t.local?.parrafos) && t.local.parrafos.every(isText), 'textos.local necesita titulo y parrafos');
  need(isText(t.pie), 'falta textos.pie');

  const ids = list(c.tamanos).map((s) => s.id);
  need(ids.length > 0, 'tamanos: al menos uno');
  list(c.tamanos).forEach((s, i) => need(/^[a-z]+$/.test(s.id ?? '') && ids.indexOf(s.id) === i && isText(s.nombre) && isText(s.detalle) && typeof s.mitades === 'boolean' && VIEWS.includes(s.vista) && s.escala > 0 && s.escala <= 1,
    `tamanos[${i}]: id (minúsculas, sin repetir), nombre, detalle, mitades (true/false), vista (${VIEWS.join(', ')}) y escala (hasta 1)`));
  need(Array.isArray(c.pizzas) && c.pizzas.length >= 2 && c.pizzas.length <= 12, 'pizzas: entre 2 y 12');
  list(c.pizzas).forEach((p, i) => {
    const w = `pizzas[${i}]${p?.nombre ? ` (${p.nombre})` : ''}`;
    need(isText(p.nombre) && isText(p.descripcion), `${w}: falta nombre o descripcion`);
    const precios = Object.entries(p.precios ?? {});
    need(precios.length > 0 && precios.every(([k, v]) => ids.includes(k) && isPrice(v)), `${w}: precios por tamaño (${ids.join(', ')}), al menos uno`);
    need(Array.isArray(p.toppings) && p.toppings.length > 0 && p.toppings.every((k) => TOPPINGS.includes(k)), `${w}: toppings de: ${TOPPINGS.join(', ')}`);
  });
  need(Array.isArray(c.carta), 'carta tiene que ser una lista de categorías (puede ser [])');
  list(c.carta).forEach((cat, ci) => {
    const w = `carta[${ci}]${cat?.categoria ? ` (${cat.categoria})` : ''}`;
    need(isText(cat.categoria) && Array.isArray(cat.items) && cat.items.length > 0, `${w}: categoria e items`);
    const sizes = cat.tamanos === undefined ? null : list(cat.tamanos).map((s) => s.id);
    if (sizes) need(sizes.length > 0 && list(cat.tamanos).every((s, i) => /^[a-z]+$/.test(s.id ?? '') && sizes.indexOf(s.id) === i && isText(s.nombre)), `${w}.tamanos: cada uno con id (minúsculas, sin repetir) y nombre`);
    list(cat.items).forEach((it, i) => {
      const wi = `${w}.items[${i}]${it?.nombre ? ` (${it.nombre})` : ''}`;
      if (sizes) need(isText(it.nombre) && Object.entries(it.precios ?? {}).length > 0 && Object.entries(it.precios ?? {}).every(([k, v]) => sizes.includes(k) && isPrice(v)), `${wi}: nombre y precios por tamaño (${sizes.join(', ')})`);
      else need(isText(it.nombre) && isPrice(it.precio) && (it.docena === undefined || isPrice(it.docena)), `${wi}: nombre y precio (y docena, si va, también en números)`);
    });
    if (cat.modelo === undefined) return;
    const capas = CAPAS[cat.modelo];
    need(Boolean(capas), `${w}.modelo: uno de ${Object.keys(CAPAS).join(', ')}`);
    need(isText(cat.armar), `${w}: falta armar (el título del panel, ej. 'Armá tu pancho')`);
    need(cat.aderezos === undefined || list(cat.aderezos).every((a) => isText(a.nombre) && HEX.test(a.color ?? '')), `${w}.aderezos: cada uno con nombre y color tipo #a1b2c3`);
    need(cat.extras === undefined || list(cat.extras).every((e) => isText(e.nombre) && isPrice(e.precio) && list(e.capas).every((k) => capas?.includes(k))), `${w}.extras: cada uno con nombre, precio y capas de: ${(capas ?? []).join(', ') || 'ninguna'}`);
    list(cat.items).forEach((it, i) => {
      const wi = `${w}.items[${i}]${it?.nombre ? ` (${it.nombre})` : ''}`;
      if (cat.modelo === 'empanada') need(REPULGUES.includes(it.repulgue) && HEX.test(it.tono ?? ''), `${wi}: repulgue (${REPULGUES.join(', ')}) y tono tipo #a1b2c3`);
      if (cat.modelo === 'empanada') need(it.marca === undefined || /^\S{1,3}$/.test(it.marca), `${wi}: marca de 1 a 3 letras (ej. 'CC')`);
      if (cat.modelo === 'hamburguesa') need(Array.isArray(it.capas) && it.capas.length > 0 && it.capas.every((k) => capas.includes(k)), `${wi}: capas de: ${capas.join(', ')}`);
      if (cat.modelo === 'pancho') need(it.largo === undefined || (it.largo >= 1 && it.largo <= 1.4), `${wi}: largo entre 1 y 1,4`);
    });
  });
  const models = list(c.carta).map((cat) => cat.modelo).filter(Boolean);
  need(new Set(models).size === models.length, 'carta: cada modelo 3D en una sola categoría');
  return errs;
}
