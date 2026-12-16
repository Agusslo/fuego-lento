// node src/anim.test.js — piezas que caen: las que quedan no se mueven, las que salen se esconden antes de que entren las nuevas
import assert from 'node:assert/strict';
import { createPieces, DROP_END } from './anim.js';
const log = {};
const piece = (name, delay) => ({ delay, draw: (lift, sx, sy, k, age) => { log[name] = { lift, k, age }; } });
const ps = createPieces();
const a = piece('a', 0), b = piece('b', 0.1);
ps.set([['a', a], ['b', b]], false);
assert.equal(log.a.k, 1); assert.equal(log.b.lift, 0);
// b se va, c entra, a queda
const c = piece('c', 0.5);
ps.set([['a', piece('a2', 0)], ['c', c]], true);
ps.tick(0.1); // saliendo b
assert.ok(log.b.k < 1 && log.b.k > 0);
assert.equal(log.c, undefined);
ps.tick(0.25); // ya salió: b escondida, c empieza a caer (start 0)
assert.equal(log.b.k, 0);
assert.equal(log.a.k, 1); assert.equal(log.a.lift, 0); // a se queda (misma pieza vieja)
assert.equal(log.a2, undefined);
assert.ok(log.c.k === 1 && log.c.lift > 0);
let n = 0; while (ps.tick(0.05)) n++;
assert.equal(log.c.lift, 0); assert.ok(n < (DROP_END + 0.2) / 0.05);
console.log('pieces ok');
