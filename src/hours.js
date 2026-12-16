// Horarios de apertura (config.apertura, con varios turnos por día y config.cerrado): si está abierto ahora,
// cuándo abre y los datos para buscadores.
// Todo en la hora del local (config.zonaHoraria), no en la del que mira la página.

export const DAY_KEYS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
const SCHEMA_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MS = 864e5;
const toMin = (hhmm) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3, 5);

// Día del local como fecha UTC a medianoche (para recorrer días sin husos horarios) y minutos desde medianoche
function localNow(date, tz) {
  const p = {};
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  for (const { type, value } of fmt.formatToParts(date)) p[type] = +value;
  return { day: Date.UTC(p.year, p.month - 1, p.day), min: p.hour * 60 + p.minute };
}
const mmdd = (d) => d.toISOString().slice(5, 10);
const applies = (r, day, closed) => {
  const d = new Date(day);
  return (r.dias === 'todos' || r.dias.includes(DAY_KEYS[d.getUTCDay()])) && (!r.meses || r.meses.includes(d.getUTCMonth() + 1)) && !closed.includes(mmdd(d));
};

/**
 * @param {string[]} closed fechas 'MM-DD' en que no abre (el turno que cruza la medianoche cuenta para el día que abre)
 * @returns {{abierto: true} | {abierto: false, dias: number, abre: string, fecha: Date} | null}
 *   dias: cuántos días faltan para que abra (0 = hoy); null si no abre en todo un año
 */
export function openStatus(rules, date, tz, closed = []) {
  const { day, min } = localNow(date, tz);
  const open = rules.some((r) => {
    const a = toMin(r.abre), c = toMin(r.cierra);
    const overnight = c <= a;
    if (applies(r, day, closed) && min >= a && (overnight || min < c)) return true;
    return overnight && min < c && applies(r, day - DAY_MS, closed); // lo que quedó abierto desde anoche
  });
  if (open) return { abierto: true };
  for (let k = 0; k <= 366; k++) {
    const d = day + k * DAY_MS;
    const next = rules.filter((r) => applies(r, d, closed) && (k > 0 || toMin(r.abre) > min)).map((r) => r.abre).sort()[0];
    if (next) return { abierto: false, dias: k, abre: next, fecha: new Date(d) };
  }
  return null;
}

/** Cuándo abre un local cerrado: "a las 20 h", "mañana a las 12 h", "el martes a las 12 h". */
export function opensAt(st) {
  const h = +st.abre.slice(0, 2), m = st.abre.slice(3);
  const at = `${h === 1 ? 'a la' : 'a las'} ${h}${m === '00' ? '' : ':' + m} h`;
  const fmt = (o) => new Intl.DateTimeFormat('es', { ...o, timeZone: 'UTC' }).format(st.fecha);
  const when = st.dias === 0 ? '' : st.dias === 1 ? 'mañana ' : st.dias < 7 ? `el ${fmt({ weekday: 'long' })} ` : `el ${fmt({ day: 'numeric', month: 'long' })} `;
  return when + at;
}

/** Texto del cartel: "Abierto ahora" o "Cerrado · abre mañana a las 11 h". '' si nunca abre. */
export const openLabel = (st) => (!st ? '' : st.abierto ? 'Abierto ahora' : `Cerrado · abre ${opensAt(st)}`);

// Tramos seguidos de meses, también los que cruzan el año: [12, 1, 2, 3] → [[12, 3]]
function monthRuns(meses) {
  const has = (m) => meses.includes(((m - 1 + 12) % 12) + 1);
  return meses.filter((m) => !has(m - 1)).map((s) => {
    let e = s;
    while (has(e + 1)) e = (e % 12) + 1;
    return [s, e];
  });
}
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);

/**
 * openingHoursSpecification de schema.org. Los horarios por temporada llevan las fechas de la temporada actual o la próxima.
 * shortcut: las fechas son las del día del build; cualquier push las renueva (con un build por año alcanza).
 */
export function openingHoursLd(rules, today = new Date()) {
  const now = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return rules.flatMap((r) => {
    const base = {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: (r.dias === 'todos' ? DAY_KEYS : r.dias).map((d) => SCHEMA_DAYS[DAY_KEYS.indexOf(d)]),
      opens: r.abre,
      closes: r.cierra,
    };
    if (!r.meses || r.meses.length >= 12) return [base];
    return monthRuns(r.meses).map(([s, e]) => {
      const y0 = today.getUTCFullYear();
      for (const y of [y0 - 1, y0, y0 + 1]) {
        const through = Date.UTC(e < s ? y + 1 : y, e, 0); // día 0 del mes siguiente = último día del mes e
        if (through >= now) return { ...base, validFrom: isoDay(Date.UTC(y, s - 1, 1)), validThrough: isoDay(through) };
      }
      return base;
    });
  });
}
