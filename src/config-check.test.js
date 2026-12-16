// node src/config-check.test.js — la config de Fuego Lento pasa y una rota avisa cada problema
import assert from 'node:assert/strict';
import config from './config.js';
import { checkConfig } from './config-check.js';

assert.deepEqual(checkConfig(config), []);

const broken = {
  ...config,
  demo: 'si',
  whatsapp: '+54 9 2255 12-3456',
  colores: { ...config.colores, brasa: 'naranja' },
  tamanos: [{ id: 'Grande', nombre: 'Grande', detalle: '8', mitades: 'si', vista: 'redonda', escala: 2 }],
  pizzas: [{ ...config.pizzas[0], precios: { familiar: 100 }, toppings: ['anchoas'] }],
  carta: [
    { categoria: 'Bebidas', items: [{ nombre: 'Agua', precio: '2000' }] },
    { categoria: 'Empanadas', modelo: 'empanada', armar: 'Elegí', items: [{ nombre: 'Carne', precio: 1500, repulgue: 'trenzado', tono: 'dorado' }] },
    { categoria: 'Burgers', modelo: 'hamburguesa', items: [{ nombre: 'Doble', precio: 9000, capas: ['carne', 'huevo'] }], extras: [{ nombre: 'Huevo', precio: 500, capas: ['huevo'] }] },
    { categoria: 'Papas', modelo: 'papas', armar: 'Pedí', tamanos: [{ id: 'chica', nombre: 'Chica' }], items: [{ nombre: 'Fritas', precios: { grande: 5000 } }] },
    { categoria: 'Más papas', modelo: 'papas', armar: 'Pedí', items: [{ nombre: 'Fritas', precio: 5000 }] },
    { categoria: 'Tacos', modelo: 'taco', armar: 'Armá', aderezos: [{ nombre: 'Salsa', color: 'rojo' }], items: [{ nombre: 'Taco', precio: 900 }] },
  ],
  apertura: [{ dias: ['lunes'], abre: '9', cierra: '25:00', meses: [13] }],
  cerrado: ['25/12'],
  zonaHoraria: 'Villa Gesell',
  pedido: { ...config.pedido, retiro: '', delivery: '', salon: '', envio: -1, pagos: [] },
  cartaCsv: 'docs.google.com/hoja',
  analytics: { goatcounter: 'https://fuego.goatcounter.com', cloudflare: '123' },
};
const errs = checkConfig(broken).join('\n');
for (const bit of ['demo', 'whatsapp', 'colores.brasa', 'tamanos[0]', 'pizzas: entre', 'precios por tamaño', 'toppings', 'carta[0] (Bebidas).items[0]', 'Empanadas).items[0] (Carne): repulgue', 'Burgers): falta armar', 'Burgers).extras', 'Doble): capas', 'Papas).items[0] (Fritas): nombre y precios por tamaño', 'cada modelo 3D en una sola', 'Tacos).modelo', 'Tacos).aderezos', 'apertura[0].dias', 'apertura[0]: abre', 'apertura[0].meses', 'cerrado', 'zonaHoraria', 'pedido: retiro', 'pedido.envio', 'pedido.pagos', 'cartaCsv', 'analytics.goatcounter', 'analytics.cloudflare']) {
  assert.match(errs, new RegExp(bit.replace(/[[\]().]/g, '\\$&')), bit);
}
console.log('config-check ok');
