// node src/menu.test.js — renglones del carrito para la carta: unidad, docena, tamaños, aderezos y extras
import assert from 'node:assert/strict';
import { CATEGORIES, HERO, variants, itemLine } from './menu.js';

const cat = (name) => CATEGORIES.find((c) => c.categoria === name);
const emp = cat('Empanadas'), pan = cat('Panchos'), ham = cat('Hamburguesas'), pap = cat('Papas');

assert.deepEqual(HERO.map((h) => h.kind), ['pizza', 'empanada', 'pancho', 'hamburguesa', 'papas']);
assert.deepEqual(variants(emp, emp.items[0]).map((v) => v.k), ['u', 'd']);
assert.deepEqual(variants(pap, pap.items[0]).map((v) => v.k), ['chica', 'mediana', 'grande']);

assert.deepEqual(itemLine(emp, emp.items[0]), { nombre: 'Carne cortada a cuchillo', detalle: 'Empanadas', p: 1600 });
assert.deepEqual(itemLine(emp, emp.items[0], { k: 'd' }), { nombre: 'Carne cortada a cuchillo', detalle: 'Empanadas · docena', p: 17000 });
assert.deepEqual(itemLine(pap, pap.items[1], { k: 'grande' }), { nombre: 'Papas con cheddar', detalle: 'Papas · grande', p: 8000 });
assert.equal(itemLine(pap, pap.items[0], { k: 'u' }), null); // las papas se venden por tamaño
assert.equal(itemLine(pan, pan.items[0], { k: 'd' }), null);

const full = itemLine(pan, pan.items[0], { aderezos: pan.aderezos, extras: pan.extras });
assert.equal(full.detalle, 'Panchos · con mostaza, ketchup y mayonesa · + Papas pay');
assert.equal(full.p, 3500 + 800);
assert.equal(itemLine(ham, ham.items[0], { extras: ham.extras }).p, 11500 + 3500 + 1500);
assert.equal(itemLine(pan, pan.items[1], { aderezos: [pan.aderezos[1]] }).detalle, 'Panchos · con ketchup');
console.log('menu ok');
