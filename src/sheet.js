// Precios, descripciones y stock desde una Google Sheet publicada como CSV (config.cartaCsv). Ver README.

/** CSV a filas (comillas, comas y saltos de línea dentro de las comillas, \r\n de Google). */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** Para comparar nombres sin importar mayúsculas, tildes ni espacios de más. */
export const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Columna `nombre` (obligatoria) y las que quieras, en cualquier orden: `descripcion`, `stock` ("no" o "sin" = sin stock)
 * y precios: `precio` y `docena` para la carta, y una por tamaño de pizza (`grande`, `chica`…, los id de config.tamanos).
 * @returns {Map<string, {descripcion: string, sinStock: boolean|null, precios: Object<string, number>}>} por nombre normalizado
 */
export function readSheet(text) {
  const [head = [], ...rows] = parseCsv(text);
  const keys = head.map(norm);
  const iName = keys.indexOf('nombre');
  if (iName < 0) throw new Error('la planilla necesita la columna "nombre"');
  const out = new Map();
  for (const r of rows) {
    const name = norm(r[iName] ?? '');
    if (!name) continue;
    const item = { descripcion: '', sinStock: null, precios: {} };
    keys.forEach((k, i) => {
      const v = (r[i] ?? '').trim();
      if (i === iName || !v || !k) return;
      if (k === 'descripcion') item.descripcion = v;
      else if (k === 'stock') item.sinStock = /^(no|sin)/.test(norm(v));
      else {
        const price = Number(v.replace(/\D/g, '')); // "$ 4.500" → 4500
        if (price > 0) item.precios[k] = price;
      }
    });
    out.set(name, item);
  }
  return out;
}

export async function loadSheet(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`la planilla respondió ${res.status}`);
  return readSheet(await res.text());
}
