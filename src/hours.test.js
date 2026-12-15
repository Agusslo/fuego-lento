// node src/hours.test.js — cartel de abierto/cerrado y horarios para buscadores
import assert from 'node:assert/strict';
import { openStatus, openLabel, openingHoursLd } from './hours.js';

const TZ = 'America/Argentina/Buenos_Aires'; // UTC-3
const rules = [
  { dias: 'todos', abre: '11:00', cierra: '01:00', meses: [12, 1, 2, 3] },
  { dias: ['sab', 'dom'], abre: '13:00', cierra: '22:00', meses: [4, 11] },
];
const at = (iso) => openLabel(openStatus(rules, new Date(iso), TZ));

assert.equal(at('2026-12-14T15:00:00-03:00'), 'Abierto ahora'); // lunes de diciembre
assert.equal(at('2026-12-15T00:30:00-03:00'), 'Abierto ahora'); // después de medianoche, sigue lo de anoche
assert.equal(at('2026-12-15T01:00:00-03:00'), 'Cerrado · abre a las 11 h');
assert.equal(at('2026-12-15T09:00:00Z'), 'Cerrado · abre a las 11 h'); // 6 h en el local, aunque el cliente esté en otro huso
assert.equal(at('2027-04-02T12:00:00-03:00'), 'Cerrado · abre mañana a las 13 h'); // viernes de abril
assert.equal(at('2027-04-01T12:00:00-03:00'), 'Cerrado · abre el sábado a las 13 h'); // jueves
assert.equal(at('2027-04-01T00:30:00-03:00'), 'Abierto ahora'); // la noche del 31/3 sigue hasta la 1
assert.equal(at('2027-04-01T01:30:00-03:00'), 'Cerrado · abre el sábado a las 13 h'); // abril es solo finde
assert.equal(at('2027-06-10T12:00:00-03:00'), 'Cerrado · abre el 6 de noviembre a las 13 h'); // invierno: primer sábado de noviembre
assert.equal(openLabel(openStatus([{ dias: ['lun'], abre: '01:30', cierra: '03:00' }], new Date('2026-12-14T00:10:00-03:00'), TZ)), 'Cerrado · abre a la 1:30 h');
assert.equal(openStatus([], new Date(), TZ), null);

const ld = openingHoursLd(rules, new Date('2026-12-14T12:00:00Z'));
assert.deepEqual(ld[0], { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '11:00', closes: '01:00', validFrom: '2026-12-01', validThrough: '2027-03-31' });
assert.deepEqual(ld.slice(1).map((s) => [s.validFrom, s.validThrough]), [['2027-04-01', '2027-04-30'], ['2027-11-01', '2027-11-30']]);
assert.deepEqual(openingHoursLd(rules, new Date('2027-02-01T12:00:00Z'))[0].validFrom, '2026-12-01'); // en plena temporada, la actual
assert.equal(openingHoursLd([{ dias: ['lun'], abre: '10:00', cierra: '18:00' }])[0].validFrom, undefined);

// Pizzería: dos turnos por día, lunes cerrado y feriados (los de config.js)
const turnos = [
  { dias: ['mar', 'mie', 'jue', 'vie', 'sab', 'dom'], abre: '12:00', cierra: '15:00' },
  { dias: ['mar', 'mie', 'jue', 'dom'], abre: '20:00', cierra: '00:30' },
  { dias: ['vie', 'sab'], abre: '20:00', cierra: '01:30' },
];
const pz = (iso, closed = ['12-25', '01-01']) => openLabel(openStatus(turnos, new Date(iso), TZ, closed));
assert.equal(pz('2026-12-15T13:00:00-03:00'), 'Abierto ahora'); // martes al mediodía
assert.equal(pz('2026-12-15T16:00:00-03:00'), 'Cerrado · abre a las 20 h'); // entre turnos
assert.equal(pz('2026-12-16T00:15:00-03:00'), 'Abierto ahora'); // turno del martes después de medianoche
assert.equal(pz('2026-12-16T00:30:00-03:00'), 'Cerrado · abre a las 12 h');
assert.equal(pz('2026-12-19T01:15:00-03:00'), 'Abierto ahora'); // viernes cierra 1:30
assert.equal(pz('2026-12-14T21:00:00-03:00'), 'Cerrado · abre mañana a las 12 h'); // lunes cerrado
assert.equal(pz('2026-12-13T23:00:00-03:00'), 'Abierto ahora'); // domingo a la noche
assert.equal(pz('2026-12-14T00:20:00-03:00'), 'Abierto ahora'); // sigue el domingo aunque el lunes cierre
assert.equal(pz('2026-12-24T23:00:00-03:00'), 'Abierto ahora'); // nochebuena (jueves) abre
assert.equal(pz('2026-12-25T00:10:00-03:00'), 'Abierto ahora'); // el turno de la nochebuena sigue pasada la medianoche
assert.equal(pz('2026-12-25T13:00:00-03:00'), 'Cerrado · abre mañana a las 12 h'); // 25 cerrado todo el día
assert.equal(pz('2026-12-25T13:00:00-03:00', []), 'Abierto ahora'); // sin feriados cargados abre
console.log('hours ok');
