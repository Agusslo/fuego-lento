# Fuego Lento

Plantilla web para pizzerías (demo con un local inventado). Base copiada de Marea Helados.

## Commits

- No agregar líneas `Co-Authored-By` ni `Claude-Session` (ni ningún otro trailer de atribución) en los mensajes de commit.
- Formato: `<tipo>: <descripción>` (feat, fix, refactor, docs, chore, perf, style).

## Correr

- `npm run dev` levanta Vite en http://localhost:5173.
- `npm run build` genera `dist/`.
- `npm test` revisa `src/config.js`, los horarios, la planilla y el pedido.

## Publicar

- La demo se publica en GitHub Pages con cada push a `main` (`.github/workflows/pages.yml`, build con `--base=/<repo>/`).
- Los sitios de clientes van en Cloudflare Pages (`npm run build`, salida `dist`): GitHub Pages no permite uso comercial.
