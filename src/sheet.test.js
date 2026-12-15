// node src/sheet.test.js — lectura de la planilla de precios, descripciones y stock
import assert from 'node:assert/strict';
import { parseCsv, readSheet } from './sheet.js';

assert.deepEqual(parseCsv('a,b\r\n"x, ""y""",2\r\n"línea\nnueva",3'), [['a', 'b'], ['x, "y"', '2'], ['línea\nnueva', '3']]);
const rows = readSheet('Grande,Nombre,Descripción,Chica,Precio,Docena,Stock\r\n$ 14.900,Muzzarella ,"Con orégano, nueva",11.000,,,\r\n,Carne cortada a cuchillo,,,1700,18000,sí\r\n,Humita,,,,,No hay\r\n');
assert.deepEqual(rows.get('muzzarella'), { descripcion: 'Con orégano, nueva', sinStock: null, precios: { grande: 14900, chica: 11000 } });
assert.deepEqual(rows.get('carne cortada a cuchillo'), { descripcion: '', sinStock: false, precios: { precio: 1700, docena: 18000 } });
assert.equal(rows.get('humita').sinStock, true);
assert.deepEqual(rows.get('humita').precios, {}); // sin precio: quedan los de config.js
assert.throws(() => readSheet('sabor,valor\nx,1'), /nombre/);
console.log('sheet ok');
