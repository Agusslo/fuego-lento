import config from './config.js';
import { money } from './render.js';
import { subtotal, shipping } from './menu.js';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * Texto del pedido para WhatsApp: los renglones, aclaraciones, envío, total y los datos del paso final.
 * @param {{nombre: string, detalle: string, q: number, p: number}[]} cart
 * @param {{nombre?: string, entrega?: string, direccion?: string, ubicacion?: string, hora?: string, pago?: string, pagaCon?: string, aclaraciones?: string, cerrado?: boolean}} d
 */
export function orderText(cart, d) {
  const delivery = d.entrega === config.pedido.delivery;
  const envio = shipping(cart, d.entrega);
  const lines = [
    config.saludoWhatsapp,
    ...(d.cerrado ? ['*Pedido para cuando abran*'] : []),
    ...cart.map((c) => `- ${c.q}x ${c.nombre} (${c.detalle}) ${money(c.p * c.q)}`),
  ];
  if (clean(d.aclaraciones)) lines.push('Aclaraciones: ' + clean(d.aclaraciones));
  if (envio) lines.push('Envío: ' + money(envio));
  lines.push('Total: ' + money(subtotal(cart) + envio), '', 'Nombre: ' + clean(d.nombre), 'Entrega: ' + clean(d.entrega));
  if (delivery && clean(d.direccion)) lines.push('Dirección: ' + clean(d.direccion));
  // solo "lat,lng" (lo arma main.js con la ubicación del celu): nada raro entra al link
  if (delivery && /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(d.ubicacion ?? '')) lines.push('Ubicación: https://maps.google.com/?q=' + d.ubicacion);
  const pagaCon = /efectivo/i.test(d.pago ?? '') && +String(d.pagaCon ?? '').replace(/\D/g, ''); // solo el número: "$ 20.000" = 20000
  lines.push('Horario: ' + (clean(d.hora) || 'lo antes posible'), 'Pago: ' + clean(d.pago) + (pagaCon ? ` (paga con ${money(pagaCon)})` : ''));
  return lines.join('\n');
}

export const whatsappUrl = (text) => `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(text)}`;
