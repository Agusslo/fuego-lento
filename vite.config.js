import { defineConfig } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { prerender, faviconSvg, manifest } from './src/render.js';
import config from './src/config.js';
import { checkConfig } from './src/config-check.js';

const problems = checkConfig(config);
if (problems.length) throw new Error('Revisá src/config.js:\n  - ' + problems.join('\n  - '));

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
// Viene de tu compu, de una pestaña de este mismo sitio y con un dominio local: así ninguna otra página
// abierta en el navegador puede mandar posters (ni directo ni con DNS rebinding)
const isOwnPage = (req) => LOOPBACK.has(req.socket.remoteAddress) && req.headers['sec-fetch-site'] === 'same-origin' && LOCAL_HOST.test(req.headers.host ?? '');
const MAX_BODY_BYTES = 12_000_000;
const POSTER_COUNT = config.pizzas.length;
const MODELS = config.carta.map((c) => c.modelo).filter(Boolean); // un poster por modelo 3D de la carta

const isWebp = (buf) => buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
const isPng = (buf) => buf.toString('hex', 0, 8) === '89504e470d0a1a0a';
const isJpeg = (buf) => buf.toString('hex', 0, 3) === 'ffd8ff';
const b64 = (v) => Buffer.from(String(v), 'base64');
// .ico de una sola imagen PNG adentro (lo aceptan todos los navegadores actuales)
function icoFromPng(png, size) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // tipo: ícono
  head.writeUInt16LE(1, 4); // una imagen
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

// Solo en dev: recibe las imágenes que genera http://localhost:5173/?posters (posters-dev.js) y las guarda en public/:
// un poster por pizza y por modelo, favicon.ico, apple-touch-icon.png y share.jpg. Llegan todas en un pedido: escribir en
// public/ puede recargar la página y cortaría una generación de a una.
const posterWriter = {
  name: 'poster-writer',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__posters', async (req, res) => {
      if (req.method !== 'POST' || !isOwnPage(req)) {
        res.statusCode = 403;
        return res.end();
      }
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > MAX_BODY_BYTES) { res.statusCode = 413; return res.end(); }
        chunks.push(c);
      }
      let got = null;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const names = Object.keys(body.named ?? {});
        if (Array.isArray(body.posters) && body.posters.length === POSTER_COUNT && names.length === MODELS.length && names.every((k) => MODELS.includes(k))) {
          got = { posters: body.posters.map(b64), named: MODELS.map((k) => [k, b64(body.named[k])]), icon32: b64(body.icon32), icon180: b64(body.icon180), share: b64(body.share) };
        }
      } catch {
        got = null;
      }
      if (!got || !got.posters.every(isWebp) || !got.named.every(([, b]) => isWebp(b)) || !isPng(got.icon32) || !isPng(got.icon180) || !isJpeg(got.share)) {
        res.statusCode = 400;
        return res.end(`se esperaban ${POSTER_COUNT} WebP de pizzas, uno por modelo (${MODELS.join(', ')}), dos PNG y un JPEG`);
      }
      await mkdir('public/posters', { recursive: true });
      await Promise.all([
        ...got.posters.map((b, i) => writeFile(`public/posters/${i}.webp`, b)),
        ...got.named.map(([k, b]) => writeFile(`public/posters/${k}.webp`, b)), // k viene de config.js, no del pedido
        writeFile('public/favicon.ico', icoFromPng(got.icon32, 32)),
        writeFile('public/apple-touch-icon.png', got.icon180),
        writeFile('public/share.jpg', got.share),
      ]);
      res.end('ok');
    });
  },
};

// Rellena los <!--clave--> de index.html con la primera pizza (ver src/render.js)
const prerenderPage = {
  name: 'prerender',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      const parts = prerender();
      return html.replace(/<!--(\w+)-->/g, (m, key) => parts[key] ?? m);
    },
  },
};

// favicon.svg y site.webmanifest salen de config.js: en dev se sirven, al construir se escriben en dist/
const brandFiles = () => ({ 'favicon.svg': ['image/svg+xml', faviconSvg()], 'site.webmanifest': ['application/manifest+json', manifest()] });
const brand = {
  name: 'brand-files',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const file = brandFiles()[req.url.split('?')[0].slice(1)];
      if (!file) return next();
      res.setHeader('content-type', file[0]);
      res.end(file[1]);
    });
  },
  generateBundle() {
    for (const [fileName, [, source]] of Object.entries(brandFiles())) this.emitFile({ type: 'asset', fileName, source });
  },
};

// El 3D y el primer producto (la pizza) se piden con el HTML, en baja prioridad: el poster sigue primero, pero cuando
// main.js los importa (después del primer pintado) ya están bajados. Con sus dependencias, sin el index.
const PRELOAD_3D = ['src/stage.js', 'src/pizza.js'];
let base = '/';
const preload3d = {
  name: 'preload-3d',
  apply: 'build',
  configResolved(c) { base = c.base; },
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
      const byId = new Map(chunks.map((c) => [c.fileName, c]));
      const files = new Set();
      const add = (c) => { if (!c || c.isEntry || files.has(c.fileName)) return; files.add(c.fileName); c.imports.forEach((f) => add(byId.get(f))); };
      for (const id of PRELOAD_3D) {
        const c = chunks.find((x) => x.facadeModuleId?.replaceAll('\\', '/').endsWith(id));
        if (!c) throw new Error(`preload-3d: no está el chunk de ${id}`);
        add(c);
      }
      return [...files].map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', href: base + f, fetchpriority: 'low' }, injectTo: 'head' }));
    },
  },
};

export default defineConfig({ plugins: [prerenderPage, posterWriter, brand, preload3d] });
