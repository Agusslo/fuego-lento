import config from './config.js';
import { norm } from './sheet.js';

// La carta a partir de config.js: pizzas, tamaños, categorías y las cuentas del carrito.

export const PIZZAS = config.pizzas;
export const SIZES = config.tamanos;
export const CATEGORIES = config.carta;
// Lo que el 3D sabe dibujar (pizza.js). salsa y muzzarella son capas; el resto cae encima
export const TOPPINGS = ['salsa', 'muzzarella', 'aceitunas', 'jamon', 'morron', 'cebolla', 'rucula', 'tomate'];
export const VIEWS = ['entera', 'media', 'porcion'];

/** Precio de una pizza: mitad y mitad se cobra la mitad más cara. null si no se vende en ese tamaño. */
export function pizzaPrice(a, b, sizeId) {
  const pa = a.precios[sizeId], pb = (b ?? a).precios[sizeId];
  return pa && pb ? Math.max(pa, pb) : null;
}

/** Renglón del carrito para una pizza (b = la otra mitad, o null). */
export function pizzaLine(a, b, size) {
  const half = b && b !== a;
  return {
    nombre: half ? `Pizza mitad ${a.nombre} / mitad ${b.nombre}` : `Pizza ${a.nombre}`,
    detalle: `${size.nombre} · ${size.detalle}`,
    p: pizzaPrice(a, half ? b : null, size.id),
  };
}

/** Carrito nuevo con el renglón sumado: si ya está el mismo producto, aumenta la cantidad. */
export function addLine(cart, line, q = 1) {
  const i = cart.findIndex((c) => c.nombre === line.nombre && c.detalle === line.detalle);
  if (i < 0) return [...cart, { ...line, q }];
  return cart.map((c, k) => (k === i ? { ...c, q: Math.min(99, c.q + q) } : c));
}

export const subtotal = (cart) => cart.reduce((a, c) => a + c.p * c.q, 0);
/** Envío: solo con delivery y si hay algo en el carrito. */
export const shipping = (cart, entrega) => (cart.length && entrega && entrega === config.pedido.delivery ? config.pedido.envio : 0);

/** Pisa precios, descripciones y stock con los de la planilla (sheet.js), por nombre. */
export function applySheet(rows) {
  for (const it of [...PIZZAS, ...CATEGORIES.flatMap((c) => c.items)]) {
    const r = rows.get(norm(it.nombre));
    if (!r) continue;
    if (r.descripcion) it.descripcion = r.descripcion;
    if (r.sinStock !== null) it.sinStock = r.sinStock;
    if (it.precios) SIZES.forEach((s) => { if (r.precios[s.id] && it.precios[s.id]) it.precios[s.id] = r.precios[s.id]; });
    else {
      if (r.precios.precio) it.precio = r.precios.precio;
      if (r.precios.docena && it.docena) it.docena = r.precios.docena;
    }
  }
}
