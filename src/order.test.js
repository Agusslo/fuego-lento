// node src/order.test.js — carrito, precios de mitad y mitad y el mensaje de WhatsApp
import assert from 'node:assert/strict';
import config from './config.js';
import { orderText } from './order.js';
import { PIZZAS, SIZES, pizzaLine, pizzaPrice, addLine, subtotal, shipping } from './menu.js';

const [muzza, napo, , , rucula, fugazza] = PIZZAS;
const [grande, , , porcion] = SIZES;

// mitad y mitad: la mitad más cara; un tamaño que una de las dos no tiene no se vende
assert.equal(pizzaPrice(muzza, rucula, 'grande'), 18500);
assert.equal(pizzaPrice(rucula, null, 'porcion'), null);
assert.equal(pizzaPrice(muzza, fugazza, 'media'), null);
assert.deepEqual(pizzaLine(muzza, napo, grande), { nombre: 'Pizza mitad Muzzarella / mitad Napolitana', detalle: 'Grande · 8 porciones', p: 15000 });
assert.equal(pizzaLine(muzza, muzza, grande).nombre, 'Pizza Muzzarella'); // dos mitades iguales = entera

// el mismo producto suma cantidad, sin tocar el carrito anterior
const c1 = addLine([], pizzaLine(muzza, null, porcion), 2);
const c2 = addLine(c1, pizzaLine(muzza, null, porcion), 1);
const cart = addLine(c2, { nombre: 'Empanada de carne cortada a cuchillo', detalle: 'Docena', p: 17000 });
assert.equal(c1[0].q, 2);
assert.equal(cart[0].q, 3);
assert.equal(subtotal(cart), 3 * 2200 + 17000);
assert.equal(shipping(cart, config.pedido.retiro), 0);
assert.equal(shipping([], config.pedido.delivery), 0);

const text = orderText(cart, { nombre: '  Agus\n', entrega: config.pedido.delivery, direccion: 'Paseo 105 n° 820', ubicacion: '-37.26,-56.97', hora: '', pago: 'Efectivo', aclaraciones: 'Bien cocida,\nsin aceitunas' });
assert.equal(text, `${config.saludoWhatsapp}
- 3x Pizza Muzzarella (Porción · una porción) $6.600
- 1x Empanada de carne cortada a cuchillo (Docena) $17.000
Aclaraciones: Bien cocida, sin aceitunas
Envío: $1.500
Total: $25.100

Nombre: Agus
Entrega: ${config.pedido.delivery}
Dirección: Paseo 105 n° 820
Ubicación: https://maps.google.com/?q=-37.26,-56.97
Horario: lo antes posible
Pago: Efectivo`);
// con retiro no van dirección, ubicación ni envío aunque hayan quedado escritos; una ubicación rara no pasa
const pickup = orderText(cart, { nombre: 'A', entrega: config.pedido.retiro, direccion: 'x', ubicacion: '-37.26,-56.97', hora: '21:30', pago: 'Transferencia' });
assert.doesNotMatch(pickup, /Dirección|Ubicación|Envío/);
assert.match(pickup, /Total: \$23\.600/);
assert.doesNotMatch(orderText(cart, { entrega: config.pedido.delivery, ubicacion: 'javascript:alert(1)' }), /Ubicación/);
// cerrado: va arriba; efectivo: con cuánto paga (solo el número, y solo con efectivo)
const later = orderText(cart, { entrega: config.pedido.retiro, pago: 'Efectivo', pagaCon: '$ 30.000', cerrado: true });
assert.equal(later.split('\n')[1], '*Pedido para cuando abran*');
assert.match(later, /Pago: Efectivo \(paga con \$30\.000\)$/);
assert.doesNotMatch(orderText(cart, { pago: 'Transferencia', pagaCon: '30000' }), /paga con|cuando abran/);
assert.doesNotMatch(orderText(cart, { pago: 'Efectivo', pagaCon: 'mucho' }), /paga con/);
console.log('order ok');
